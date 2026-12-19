const { test, before, after, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const request = require("supertest");

const { createApp } = require("../server");
const { openDatabase, initDatabase } = require("../models/db");
const userModel = require("../models/userModel");
const {
  hashPassword,
  verifyPassword,
  newSessionToken,
  hashToken,
  SESSION_COOKIE,
  seedAdmin,
  parseCookies,
} = require("../lib/auth");

const SOURCE_DB = path.join(__dirname, "..", "data", "gymnasyum.db");
let tmpDir;
let apiApp;
let apiDbPath;

const copyDb = () => {
  const dbPath = path.join(
    tmpDir,
    `test-${Date.now()}-${Math.random().toString(36).slice(2)}.db`,
  );
  fs.copyFileSync(SOURCE_DB, dbPath);
  return dbPath;
};

const openTestDb = () => {
  const db = openDatabase(copyDb());
  initDatabase(db);
  return db;
};

before(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "gymnasyum-auth-"));
});

after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

beforeEach(() => {
  apiDbPath = copyDb();
  apiApp = createApp({ dbPath: apiDbPath, adminUsername: "admin", adminPassword: "test-password" });
});

afterEach(() => {
  if (apiApp?.locals?.db) apiApp.locals.db.close();
});

test("password hashing uses salted scrypt and verifies", () => {
  const a = hashPassword("correct horse battery");
  const b = hashPassword("correct horse battery");
  assert.match(a, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
  assert.notEqual(a, b);
  assert.equal(verifyPassword("correct horse battery", a), true);
  assert.equal(verifyPassword("wrong password", a), false);
});

test("seedAdmin creates hashed admin once and rejects a weak password", () => {
  const dbA = openTestDb();
  const dbB = openTestDb();
  try {
    seedAdmin(dbA, "admin", "test-password");
    const row = userModel.findUserByUsername(dbA, "admin");
    assert.match(row.password_hash, /^scrypt\$/);
    assert.ok(!row.password_hash.includes("test-password"));
    assert.equal(verifyPassword("test-password", row.password_hash), true);

    seedAdmin(dbA, "admin", "another-password");
    assert.equal(userModel.countUsers(dbA), 1);
    assert.equal(verifyPassword("test-password", userModel.findUserByUsername(dbA, "admin").password_hash), true);

    assert.throws(() => seedAdmin(dbB, "admin", ""), /ADMIN_PASSWORD/);
    assert.throws(() => seedAdmin(dbB, "admin", "short"), /ADMIN_PASSWORD/);
  } finally {
    dbA.close();
    dbB.close();
  }
});

test("session store round-trips, rejects expired tokens, and deletes sessions", () => {
  const db = openTestDb();
  try {
    seedAdmin(db, "admin", "test-password");
    const user = userModel.findUserByUsername(db, "admin");
    const now = new Date();
    const createdAt = now.toISOString();
    const token = newSessionToken();
    userModel.createSession(db, {
      tokenHash: hashToken(token), userId: user.id, createdAt,
      expiresAt: new Date(now.getTime() + 60 * 60 * 1000).toISOString(),
    });
    const stored = db.prepare("SELECT token_hash FROM sessions").get();
    assert.notEqual(stored.token_hash, token);
    assert.equal(stored.token_hash, hashToken(token));
    assert.deepEqual(userModel.findUserBySession(db, hashToken(token), createdAt), { id: user.id, username: "admin" });

    const expired = newSessionToken();
    const past = new Date(now.getTime() - 60 * 1000).toISOString();
    userModel.createSession(db, { tokenHash: hashToken(expired), userId: user.id, createdAt: past, expiresAt: past });
    assert.equal(userModel.findUserBySession(db, hashToken(expired), createdAt), undefined);

    userModel.deleteSession(db, hashToken(token));
    assert.equal(userModel.findUserBySession(db, hashToken(token), createdAt), undefined);
  } finally {
    db.close();
  }
});

test("protected endpoints require a session", async () => {
  for (const [method, url] of [
    ["get", "/api/v1/dataset"], ["get", "/api/v1/auth/me"],
    ["post", "/api/v1/customers"], ["put", "/api/v1/follow-ups/CUST-00001"],
    ["delete", "/api/v1/customers/CUST-00001"],
  ]) {
    const res = await request(apiApp)[method](url);
    assert.equal(res.status, 401);
    assert.equal(res.body.error, "Authentication required.");
  }
  assert.equal((await request(apiApp).get("/api/v1/health")).status, 200);
});

test("login rejects bad credentials and validates the body", async () => {
  const agent = request.agent(apiApp);
  const wrong = await agent.post("/api/v1/auth/login").send({ username: "admin", password: "nope-nope" });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.body.error, "Invalid username or password.");
  assert.equal(wrong.headers["set-cookie"], undefined);
  const unknown = await agent.post("/api/v1/auth/login").send({ username: "ghost", password: "test-password" });
  assert.equal(unknown.status, 401);
  const missing = await agent.post("/api/v1/auth/login").send({ username: "admin" });
  assert.equal(missing.status, 400);
  assert.equal(missing.body.field, "password");
});

test("login, me, and logout lifecycle", async () => {
  const agent = request.agent(apiApp);
  const login = await agent.post("/api/v1/auth/login").send({ username: "admin", password: "test-password" });
  assert.equal(login.status, 200);
  assert.deepEqual(login.body, { user: { username: "admin" } });
  const cookie = login.headers["set-cookie"][0];
  assert.match(cookie, /^gymnasyum_session=/);
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Lax/i);
  assert.equal((await agent.get("/api/v1/auth/me")).body.user.username, "admin");
  assert.equal((await agent.get("/api/v1/dataset")).status, 200);
  const logout = await agent.post("/api/v1/auth/logout");
  assert.equal(logout.status, 204);
  assert.equal((await agent.get("/api/v1/auth/me")).status, 401);
});

test("expired sessions are rejected and passwords are stored hashed", async () => {
  const db = apiApp.locals.db;
  const user = db.prepare("SELECT id, password_hash FROM users WHERE username = ?").get("admin");
  assert.match(user.password_hash, /^scrypt\$/);
  assert.ok(!user.password_hash.includes("test-password"));

  const token = newSessionToken();
  const past = new Date(Date.now() - 60_000).toISOString();
  db.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
    .run(hashToken(token), user.id, past, past);
  const res = await request(apiApp).get("/api/v1/auth/me").set("Cookie", `${SESSION_COOKIE}=${token}`);
  assert.equal(res.status, 401);
  assert.equal(res.body.error, "Authentication required.");
});

test("cross-site cookie options set SameSite=None and Secure", async () => {
  const dbPath = copyDb();
  const crossApp = createApp({
    dbPath, adminUsername: "admin", adminPassword: "test-password",
    cookieSecure: true, cookieSameSite: "none", corsOrigin: "https://frontend.example",
  });
  try {
    const res = await request(crossApp).post("/api/v1/auth/login")
      .send({ username: "admin", password: "test-password" });
    assert.equal(res.status, 200);
    const cookie = res.headers["set-cookie"][0];
    assert.match(cookie, /SameSite=None/i);
    assert.match(cookie, /Secure/i);
  } finally {
    crossApp.locals.db.close();
  }
});

test("parseCookies handles missing, duplicate, and malformed cookies", () => {
  assert.deepEqual(parseCookies(undefined), {});
  assert.deepEqual(parseCookies(""), {});
  assert.deepEqual(parseCookies("a=1; b=two=2; a=first"), { a: "1", b: "two=2" });
  assert.deepEqual(parseCookies("bad=%E0%A4%A; ok=1"), { ok: "1" });
});

test("startup fails without ADMIN_PASSWORD and rejects bad cookie options", () => {
  const dbPath = copyDb();
  assert.throws(() => createApp({ dbPath, adminUsername: "admin", adminPassword: "" }), /ADMIN_PASSWORD/);
  assert.throws(() => createApp({ dbPath, adminPassword: "test-password", cookieSameSite: "none" }), /COOKIE_SECURE/);
  assert.throws(() => createApp({ dbPath, adminPassword: "test-password", cookieSameSite: "weird" }), /COOKIE_SAMESITE/);
  assert.throws(
    () => createApp({ dbPath, adminPassword: "test-password", cookieSameSite: "none", cookieSecure: true, corsOrigin: "*" }),
    /CORS_ORIGIN/,
  );
});

const {
  randomBytes,
  scryptSync,
  timingSafeEqual,
  createHash,
} = require("node:crypto");
const userModel = require("../models/userModel");

const SESSION_COOKIE = "gymnasyum_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

function verifyPassword(password, stored) {
  if (typeof stored !== "string") return false;
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hash] = parts;
  if (!/^[0-9a-f]{32}$/.test(salt) || !/^[0-9a-f]{128}$/.test(hash)) return false;
  try {
    const expected = Buffer.from(hash, "hex");
    const actual = scryptSync(password, salt, 64);
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function newSessionToken() {
  return randomBytes(32).toString("hex");
}

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function parseCookies(header) {
  const cookies = {};
  if (!header) return cookies;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    const name = part.slice(0, index).trim();
    if (!name || name in cookies) continue;
    let value = part.slice(index + 1).trim();
    try {
      value = decodeURIComponent(value);
    } catch {
      continue;
    }
    cookies[name] = value;
  }
  return cookies;
}

function seedAdmin(db, username, password) {
  if (userModel.countUsers(db) > 0) return;
  if (!username || typeof password !== "string" || password.length < 8) {
    throw new Error("ADMIN_PASSWORD must be at least 8 characters to create the admin account.");
  }
  userModel.createUser(db, {
    username,
    passwordHash: hashPassword(password),
    createdAt: new Date().toISOString(),
  });
}

function requireAuth(req, res, next) {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (!token) {
    return res.status(401).json({ error: "Authentication required." });
  }
  const user = userModel.findUserBySession(
    req.app.locals.db,
    hashToken(token),
    new Date().toISOString(),
  );
  if (!user) {
    return res.status(401).json({ error: "Authentication required." });
  }
  req.user = user;
  return next();
}

module.exports = {
  SESSION_COOKIE,
  SESSION_TTL_MS,
  hashPassword,
  verifyPassword,
  newSessionToken,
  hashToken,
  parseCookies,
  seedAdmin,
  requireAuth,
};

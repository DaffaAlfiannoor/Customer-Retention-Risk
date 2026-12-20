const { test, before, after, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const request = require("supertest");

const { createApp } = require("../server");
const { rowToCustomer } = require("../models/customerModel");
const { scoreCustomer } = require("../lib/scoring");

const SOURCE_DB = path.join(__dirname, "..", "data", "gymnasyum.db");
let tmpDir;
let app;
let agent;

const createPayload = {
  packageType: "Monthly",
  coachId: "COACH-005",
  personalTraining: true,
  preferredVisitsPerWeek: 3,
  attendedSessions: 6,
  missedSessions: 14,
  recentAttendanceRate: 0.2,
  maxConsecutiveAbsences: 5,
  daysSinceLastVisit: 16,
  packageUsageRatio: 0.25,
  daysToPackageExpiry: 5,
  renewalCount: 0,
  rescheduleCount: 3,
  adminContactCount: 4,
  noResponseCount: 2,
};

const healthyPayload = {
  packageType: "Annual",
  coachId: "COACH-005",
  personalTraining: true,
  preferredVisitsPerWeek: 3,
  attendedSessions: 30,
  missedSessions: 2,
  recentAttendanceRate: 0.95,
  maxConsecutiveAbsences: 0,
  daysSinceLastVisit: 1,
  packageUsageRatio: 0.78,
  daysToPackageExpiry: 24,
  renewalCount: 2,
  rescheduleCount: 0,
  adminContactCount: 0,
  noResponseCount: 0,
};

const previewPayload = {
  packageType: "Monthly",
  coachId: "COACH-003",
  personalTraining: false,
  preferredVisitsPerWeek: 3,
  attendedSessions: 6,
  missedSessions: 14,
  recentAttendanceRate: 0.2,
  maxConsecutiveAbsences: 6,
  daysSinceLastVisit: 18,
  packageUsageRatio: 0.25,
  daysToPackageExpiry: 5,
  renewalCount: 0,
  rescheduleCount: 4,
  adminContactCount: 4,
  noResponseCount: 3,
};

before(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "gymnasyum-express-"));
});

beforeEach(async () => {
  const dbPath = path.join(
    tmpDir,
    `test-${Date.now()}-${Math.random().toString(36).slice(2)}.db`,
  );
  fs.copyFileSync(SOURCE_DB, dbPath);
  app = createApp({ dbPath, adminUsername: "admin", adminPassword: "test-password" });
  agent = request.agent(app);
  const login = await agent.post("/api/v1/auth/login")
    .send({ username: "admin", password: "test-password" });
  assert.equal(login.status, 200);
});

afterEach(() => {
  if (app?.locals?.db) app.locals.db.close();
});

after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("seeded dataset matches expected shape", async () => {
  const res = await agent.get("/api/v1/dataset");
  assert.equal(res.status, 200);

  const data = res.body;
  assert.ok(data.meta.totalCustomers >= 3000);
  assert.equal(data.customers.length, data.meta.totalCustomers);
  assert.ok(data.coaches.length >= 30);

  const customer = data.customers.find((item) => item.id === "CUST-00001");
  assert.ok(customer);
  assert.equal(customer.probability, 0.9);
  assert.equal(customer.risk, "At risk");
  assert.ok("inboundContactCount" in customer);
  assert.match(data.meta.modelName, /Logistic Regression/);
  assert.ok(data.meta.modelMetrics["PR-AUC"] > 0.7);
});

test("next id and preview score", async () => {
  const next = await agent.get("/api/v1/customers/next-id");
  assert.equal(next.status, 200);
  assert.match(next.body.nextId, /^CUST-\d{5}$/);
  assert.ok(next.body.coaches.length >= 30);

  const res = await agent
    .post("/api/v1/customers/preview-score")
    .send(previewPayload);
  assert.equal(res.status, 200);

  const preview = res.body;
  assert.equal(preview.probability, 0.972);
  assert.equal(preview.risk, "At risk");
  assert.ok(preview.ruleScore >= 6);
  assert.equal(preview.derived.attendanceRate, 0.3);
  assert.equal(
    preview.derived.inboundContactCount + preview.derived.outboundContactCount,
    4,
  );
});

test("create, update, follow-up, and delete lifecycle", async () => {
  const beforeCreate = await agent.get("/api/v1/dataset");
  const baseline = beforeCreate.body.meta.totalCustomers;

  const createRes = await agent
    .post("/api/v1/customers")
    .send(createPayload);
  assert.equal(createRes.status, 201);

  const created = createRes.body.customer;
  assert.match(created.id, /^CUST-\d{5}$/);
  assert.equal(created.source, "manual");
  assert.equal(created.risk, "At risk");

  const dupRes = await agent
    .post("/api/v1/customers")
    .send({ id: created.id, packageType: "Monthly", coachId: "COACH-005" });
  assert.equal(dupRes.status, 409);
  assert.equal(dupRes.body.field, "id");

  const followUpRes = await agent
    .put(`/api/v1/follow-ups/${created.id}`)
    .send({ draft: "Halo, yuk latihan lagi!", reviewed: true });
  assert.equal(followUpRes.status, 200);

  const afterCreate = await agent.get("/api/v1/dataset");
  assert.equal(afterCreate.body.meta.totalCustomers, baseline + 1);
  assert.equal(afterCreate.body.drafts[created.id], "Halo, yuk latihan lagi!");
  assert.equal(afterCreate.body.reviewed[created.id], true);

  const updateRes = await agent
    .put(`/api/v1/customers/${created.id}`)
    .send(healthyPayload);
  assert.equal(updateRes.status, 200);
  assert.ok(updateRes.body.customer.probability < created.probability);
  assert.equal(updateRes.body.customer.risk, "Active");
  assert.equal(updateRes.body.customer.ruleScore, 0);

  const deleteRes = await agent.delete(`/api/v1/customers/${created.id}`);
  assert.equal(deleteRes.status, 200);

  const afterDelete = await agent.get("/api/v1/dataset");
  assert.equal(afterDelete.body.meta.totalCustomers, baseline);
  assert.equal(afterDelete.body.drafts[created.id], undefined);
  assert.equal(afterDelete.body.reviewed[created.id], undefined);
});

test("validation rejects invalid inputs", async () => {
  const packageRes = await agent
    .post("/api/v1/customers")
    .send({ packageType: "Weekly", coachId: "COACH-001" });
  assert.equal(packageRes.status, 400);
  assert.equal(packageRes.body.field, "packageType");

  const contactRes = await agent
    .post("/api/v1/customers")
    .send({
      packageType: "Monthly",
      coachId: "COACH-001",
      adminContactCount: 1,
      noResponseCount: 3,
    });
  assert.equal(contactRes.status, 400);
  assert.equal(contactRes.body.field, "noResponseCount");
});

test("JS scoring matches every seeded Python score", () => {
  const rows = app.locals.db.prepare("SELECT * FROM customers").all();
  assert.ok(rows.length >= 3000);

  for (const row of rows) {
    const stored = rowToCustomer(row);
    const scored = scoreCustomer(stored);

    // The seed probabilities were computed from unrounded CSV features, so
    // re-scoring the rounded DB row can legitimately differ by one 3rd decimal.
    assert.ok(
      Math.abs(scored.probability - stored.probability) <= 0.0011,
      `${stored.id}: JS ${scored.probability} vs DB ${stored.probability}`,
    );

    const expectedSignals = new Map(
      JSON.parse(row.signals_json).map((signal) => [signal.key, signal.value]),
    );
    assert.deepEqual(
      scored.signals.map((signal) => signal.key).sort(),
      [...expectedSignals.keys()].sort(),
      `${stored.id} signal keys`,
    );
    for (const signal of scored.signals) {
      assert.ok(
        Math.abs(signal.value - expectedSignals.get(signal.key)) <= 0.001,
        `${stored.id} ${signal.key} value`,
      );
    }
  }
});

test("keeps the unversioned /api alias for the deployed frontend", async () => {
  const res = await request(app).get("/api/health");
  assert.equal(res.status, 200);
  assert.equal(res.body.status, "ok");
});

test("customer names are stored, returned, and fill follow-up drafts", async () => {
  const { fillName } = require("../controllers/followUpController");
  assert.equal(fillName("Halo Kak {nama}, apa kabar?", "Reza Ferdiansyah"), "Halo Kak Reza Ferdiansyah, apa kabar?");
  assert.equal(fillName("Halo Kak {nama}, apa kabar?", ""), "Halo Kak, apa kabar?");

  const seeded = await agent.get("/api/v1/dataset");
  const sample = seeded.body.customers.find((item) => item.id === "CUST-00001");
  assert.equal(sample.name, "Reza Ferdiansyah");

  const createRes = await agent.post("/api/v1/customers").send({ ...createPayload, name: "  Siti Rahayu  " });
  assert.equal(createRes.status, 201);
  assert.equal(createRes.body.customer.name, "Siti Rahayu");

  const created = createRes.body.customer;
  const renameRes = await agent
    .put(`/api/v1/customers/${created.id}`)
    .send({ name: "Budi Santoso" });
  assert.equal(renameRes.status, 200);
  assert.equal(renameRes.body.customer.name, "Budi Santoso");
  assert.equal(renameRes.body.customer.risk, created.risk);
  assert.equal(renameRes.body.customer.attendanceRate, created.attendanceRate);
});

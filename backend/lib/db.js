const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { ACTIVE_BELOW, AT_RISK_ABOVE } = require("./scoring");

const DEFAULT_DB_PATH = path.join(__dirname, "..", "data", "gymnasyum.db");
const ID_PATTERN = /^CUST-(\d+)$/i;

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS dataset_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  package_type TEXT NOT NULL,
  coach_id TEXT NOT NULL,
  personal_training INTEGER NOT NULL DEFAULT 0,
  preferred_visits_per_week INTEGER NOT NULL DEFAULT 2,
  attendance_rate REAL NOT NULL,
  recent_attendance_rate REAL NOT NULL,
  attendance_trend REAL NOT NULL,
  attended_sessions INTEGER NOT NULL,
  missed_sessions INTEGER NOT NULL,
  visit_frequency REAL NOT NULL,
  max_consecutive_absences INTEGER NOT NULL,
  days_since_last_visit INTEGER NOT NULL,
  package_usage_ratio REAL NOT NULL,
  days_to_package_expiry INTEGER NOT NULL,
  renewal_count INTEGER NOT NULL,
  reschedule_count INTEGER NOT NULL,
  reschedule_rate REAL NOT NULL,
  admin_contact_count INTEGER NOT NULL,
  inbound_contact_count INTEGER NOT NULL,
  outbound_contact_count INTEGER NOT NULL,
  no_response_count INTEGER NOT NULL,
  follow_up_count INTEGER NOT NULL,
  resolved_count INTEGER NOT NULL,
  probability REAL NOT NULL,
  rule_score INTEGER NOT NULL,
  risk TEXT NOT NULL,
  signals_json TEXT NOT NULL,
  weekly_json TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'seed',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS follow_ups (
  customer_id TEXT PRIMARY KEY REFERENCES customers(id) ON DELETE CASCADE,
  draft TEXT NOT NULL DEFAULT '',
  reviewed INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
`;

const CUSTOMER_COLUMNS = `
  id, package_type, coach_id, personal_training, preferred_visits_per_week,
  attendance_rate, recent_attendance_rate, attendance_trend, attended_sessions, missed_sessions,
  visit_frequency, max_consecutive_absences, days_since_last_visit, package_usage_ratio,
  days_to_package_expiry, renewal_count, reschedule_count, reschedule_rate,
  admin_contact_count, inbound_contact_count, outbound_contact_count, no_response_count,
  follow_up_count, resolved_count, probability, rule_score, risk, signals_json, weekly_json,
  source, created_at, updated_at
`;

const CUSTOMER_PLACEHOLDERS = Array.from({ length: 32 }, () => "?").join(", ");

function nowIso() {
  return new Date().toISOString();
}

function openDatabase(dbPath = DEFAULT_DB_PATH) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA foreign_keys = ON");
  return db;
}

function initDatabase(db) {
  db.exec(SCHEMA_SQL);
  const count = db.prepare("SELECT COUNT(*) AS count FROM customers").get().count;
  if (count === 0) {
    throw new Error(
      "Customer database is empty. Commit the populated backend/data/gymnasyum.db "
      + "(the version in Git history is an empty seed).",
    );
  }
  return count;
}

function rowToCustomer(row) {
  return {
    id: row.id,
    packageType: row.package_type,
    coachId: row.coach_id,
    personalTraining: Boolean(row.personal_training),
    preferredVisitsPerWeek: Number(row.preferred_visits_per_week),
    attendanceRate: Number(row.attendance_rate),
    recentAttendanceRate: Number(row.recent_attendance_rate),
    attendanceTrend: Number(row.attendance_trend),
    attendedSessions: Number(row.attended_sessions),
    missedSessions: Number(row.missed_sessions),
    visitFrequency: Number(row.visit_frequency),
    maxConsecutiveAbsences: Number(row.max_consecutive_absences),
    daysSinceLastVisit: Number(row.days_since_last_visit),
    packageUsageRatio: Number(row.package_usage_ratio),
    daysToPackageExpiry: Number(row.days_to_package_expiry),
    renewalCount: Number(row.renewal_count),
    rescheduleCount: Number(row.reschedule_count),
    rescheduleRate: Number(row.reschedule_rate),
    adminContactCount: Number(row.admin_contact_count),
    inboundContactCount: Number(row.inbound_contact_count),
    outboundContactCount: Number(row.outbound_contact_count),
    noResponseCount: Number(row.no_response_count),
    followUpCount: Number(row.follow_up_count),
    resolvedCount: Number(row.resolved_count),
    probability: Number(row.probability),
    ruleScore: Number(row.rule_score),
    risk: row.risk,
    signals: JSON.parse(row.signals_json),
    weekly: JSON.parse(row.weekly_json),
    source: row.source,
  };
}

function computeCohortAttendance(customers, fallbackAttendance) {
  if (customers.length === 0) return [0, 0, 0, 0, 0, 0];
  const series = [];
  for (let week = 0; week < 6; week += 1) {
    const attended = customers.reduce((sum, customer) => sum + customer.weekly.attended[week], 0);
    const scheduled = customers.reduce((sum, customer) => sum + customer.weekly.scheduled[week], 0);
    if (scheduled > 0) {
      series.push(Math.round((attended / scheduled) * 1000) / 10);
    } else {
      series.push(fallbackAttendance[week] ?? 0);
    }
  }
  return series;
}

function fetchDatasetPayload(db) {
  const metaRows = {};
  for (const row of db.prepare("SELECT key, value FROM dataset_meta").all()) {
    metaRows[row.key] = row.value;
  }
  const customerRows = db.prepare("SELECT * FROM customers ORDER BY probability DESC, id ASC").all();
  const followupRows = db.prepare("SELECT customer_id, draft, reviewed FROM follow_ups").all();

  const customers = customerRows.map(rowToCustomer);
  const coaches = [...new Set(customers.map((customer) => customer.coachId).filter(Boolean))].sort();
  const drafts = {};
  const reviewed = {};
  for (const item of followupRows) {
    if (item.draft) drafts[item.customer_id] = item.draft;
    if (item.reviewed) reviewed[item.customer_id] = true;
  }

  const storedWeekly = JSON.parse(
    metaRows.weekly
      || '{"labels":["W1","W2","W3","W4","W5","W6"],"attendance":[0,0,0,0,0,0],"reschedules":[0,0,0,0,0,0]}',
  );
  const weekly = {
    labels: storedWeekly.labels,
    attendance: computeCohortAttendance(customers, storedWeekly.attendance || []),
    reschedules: storedWeekly.reschedules,
  };

  const modelName = metaRows.modelName || "Logistic Regression (risk_model.joblib)";
  return {
    meta: {
      cutoff: metaRows.cutoff || "2025-03-31",
      horizon: metaRows.horizon || "2025-04-01..2025-04-27",
      totalCustomers: customers.length,
      scoring: metaRows.scoring || `${modelName} probability (live API)`,
      modelName,
      modelMetrics: JSON.parse(metaRows.modelMetrics || "{}"),
      thresholds: JSON.parse(
        metaRows.thresholds
          || JSON.stringify({ activeBelow: ACTIVE_BELOW, atRiskAbove: AT_RISK_ABOVE }),
      ),
      weekly,
    },
    customers,
    drafts,
    reviewed,
    coaches,
  };
}

function nextCustomerId(db) {
  let max = 0;
  for (const row of db.prepare("SELECT id FROM customers").all()) {
    const match = ID_PATTERN.exec(row.id);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `CUST-${String(max + 1).padStart(5, "0")}`;
}

function listCoaches(db) {
  return db.prepare("SELECT DISTINCT coach_id FROM customers ORDER BY coach_id ASC").all()
    .map((row) => row.coach_id)
    .filter(Boolean);
}

function getCustomer(db, customerId) {
  const row = db.prepare("SELECT * FROM customers WHERE id = ?").get(customerId);
  return row ? rowToCustomer(row) : null;
}

function insertCustomer(db, scored, source = "manual") {
  const existing = db.prepare("SELECT 1 AS found FROM customers WHERE id = ?").get(scored.id);
  if (existing) {
    const error = new Error(`Customer ID '${scored.id}' already exists.`);
    error.code = "DUPLICATE_ID";
    throw error;
  }

  const now = nowIso();
  db.prepare(
    `INSERT INTO customers (${CUSTOMER_COLUMNS})
     VALUES (${CUSTOMER_PLACEHOLDERS})`,
  ).run(
    scored.id,
    scored.packageType,
    scored.coachId,
    scored.personalTraining ? 1 : 0,
    scored.preferredVisitsPerWeek,
    scored.attendanceRate,
    scored.recentAttendanceRate,
    scored.attendanceTrend,
    scored.attendedSessions,
    scored.missedSessions,
    scored.visitFrequency,
    scored.maxConsecutiveAbsences,
    scored.daysSinceLastVisit,
    scored.packageUsageRatio,
    scored.daysToPackageExpiry,
    scored.renewalCount,
    scored.rescheduleCount,
    scored.rescheduleRate,
    scored.adminContactCount,
    scored.inboundContactCount,
    scored.outboundContactCount,
    scored.noResponseCount,
    scored.followUpCount,
    scored.resolvedCount,
    scored.probability,
    scored.ruleScore,
    scored.risk,
    JSON.stringify(scored.signals),
    JSON.stringify(scored.weekly),
    source,
    now,
    now,
  );
  return getCustomer(db, scored.id);
}

function updateCustomerRecord(db, customerId, scored) {
  const now = nowIso();
  const result = db.prepare(
    `UPDATE customers SET
      package_type = ?, coach_id = ?, personal_training = ?, preferred_visits_per_week = ?,
      attendance_rate = ?, recent_attendance_rate = ?, attendance_trend = ?,
      attended_sessions = ?, missed_sessions = ?, visit_frequency = ?,
      max_consecutive_absences = ?, days_since_last_visit = ?, package_usage_ratio = ?,
      days_to_package_expiry = ?, renewal_count = ?, reschedule_count = ?, reschedule_rate = ?,
      admin_contact_count = ?, inbound_contact_count = ?, outbound_contact_count = ?,
      no_response_count = ?, follow_up_count = ?, resolved_count = ?,
      probability = ?, rule_score = ?, risk = ?, signals_json = ?, weekly_json = ?,
      updated_at = ?
    WHERE id = ?`,
  ).run(
    scored.packageType,
    scored.coachId,
    scored.personalTraining ? 1 : 0,
    scored.preferredVisitsPerWeek,
    scored.attendanceRate,
    scored.recentAttendanceRate,
    scored.attendanceTrend,
    scored.attendedSessions,
    scored.missedSessions,
    scored.visitFrequency,
    scored.maxConsecutiveAbsences,
    scored.daysSinceLastVisit,
    scored.packageUsageRatio,
    scored.daysToPackageExpiry,
    scored.renewalCount,
    scored.rescheduleCount,
    scored.rescheduleRate,
    scored.adminContactCount,
    scored.inboundContactCount,
    scored.outboundContactCount,
    scored.noResponseCount,
    scored.followUpCount,
    scored.resolvedCount,
    scored.probability,
    scored.ruleScore,
    scored.risk,
    JSON.stringify(scored.signals),
    JSON.stringify(scored.weekly),
    now,
    customerId,
  );
  if (result.changes === 0) return null;
  return getCustomer(db, customerId);
}

function deleteCustomerRecord(db, customerId) {
  return db.prepare("DELETE FROM customers WHERE id = ?").run(customerId).changes > 0;
}

function upsertFollowUp(db, customerId, { draft, reviewed } = {}) {
  const exists = db.prepare("SELECT 1 AS found FROM customers WHERE id = ?").get(customerId);
  if (!exists) return null;

  const current = db.prepare(
    "SELECT draft, reviewed FROM follow_ups WHERE customer_id = ?",
  ).get(customerId);
  const nextDraft = (draft === undefined || draft === null) && current
    ? current.draft
    : (draft || "");
  const nextReviewed = (reviewed === undefined || reviewed === null) && current
    ? Boolean(current.reviewed)
    : Boolean(reviewed);

  if (!nextDraft && !nextReviewed) {
    db.prepare("DELETE FROM follow_ups WHERE customer_id = ?").run(customerId);
  } else {
    db.prepare(
      `INSERT INTO follow_ups (customer_id, draft, reviewed, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(customer_id) DO UPDATE SET
         draft = excluded.draft,
         reviewed = excluded.reviewed,
         updated_at = excluded.updated_at`,
    ).run(customerId, nextDraft, nextReviewed ? 1 : 0, nowIso());
  }

  return { customerId, draft: nextDraft, reviewed: nextReviewed };
}

module.exports = {
  DEFAULT_DB_PATH,
  openDatabase,
  initDatabase,
  rowToCustomer,
  fetchDatasetPayload,
  nextCustomerId,
  listCoaches,
  getCustomer,
  insertCustomer,
  updateCustomerRecord,
  deleteCustomerRecord,
  upsertFollowUp,
};

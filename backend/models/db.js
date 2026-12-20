const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const DEFAULT_DB_PATH = path.join(__dirname, "..", "data", "gymnasyum.db");

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS dataset_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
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

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
`;

function openDatabase(dbPath = DEFAULT_DB_PATH) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA foreign_keys = ON");
  return db;
}

function initDatabase(db) {
  db.exec(SCHEMA_SQL);
  const columns = db.prepare("PRAGMA table_info(customers)").all().map((row) => row.name);
  if (!columns.includes("name")) {
    db.exec("ALTER TABLE customers ADD COLUMN name TEXT NOT NULL DEFAULT ''");
  }
  const count = db.prepare("SELECT COUNT(*) AS count FROM customers").get().count;
  if (count === 0) {
    throw new Error(
      "Customer database is empty. Commit the populated backend/data/gymnasyum.db "
      + "(the version in Git history is an empty seed).",
    );
  }
  return count;
}

module.exports = { DEFAULT_DB_PATH, openDatabase, initDatabase };

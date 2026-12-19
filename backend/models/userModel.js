function countUsers(db) {
  return Number(db.prepare("SELECT COUNT(*) AS count FROM users").get().count);
}

function createUser(db, { username, passwordHash, createdAt }) {
  const result = db.prepare(
    "INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)",
  ).run(username, passwordHash, createdAt);
  return { id: Number(result.lastInsertRowid), username };
}

function findUserByUsername(db, username) {
  const row = db.prepare(
    "SELECT id, username, password_hash FROM users WHERE username = ?",
  ).get(username);
  return row ? { id: row.id, username: row.username, password_hash: row.password_hash } : undefined;
}

function createSession(db, { tokenHash, userId, createdAt, expiresAt }) {
  db.prepare(
    "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
  ).run(tokenHash, userId, createdAt, expiresAt);
}

function findUserBySession(db, tokenHash, nowIso) {
  const row = db.prepare(
    `SELECT u.id, u.username FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`,
  ).get(tokenHash, nowIso);
  return row ? { id: row.id, username: row.username } : undefined;
}

function deleteSession(db, tokenHash) {
  db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
}

function deleteExpiredSessions(db, nowIso) {
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(nowIso);
}

module.exports = {
  countUsers,
  createUser,
  findUserByUsername,
  createSession,
  findUserBySession,
  deleteSession,
  deleteExpiredSessions,
};

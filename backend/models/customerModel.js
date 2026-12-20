const ID_PATTERN = /^CUST-(\d+)$/i;

const CUSTOMER_COLUMNS = `
  id, name, package_type, coach_id, personal_training, preferred_visits_per_week,
  attendance_rate, recent_attendance_rate, attendance_trend, attended_sessions, missed_sessions,
  visit_frequency, max_consecutive_absences, days_since_last_visit, package_usage_ratio,
  days_to_package_expiry, renewal_count, reschedule_count, reschedule_rate,
  admin_contact_count, inbound_contact_count, outbound_contact_count, no_response_count,
  follow_up_count, resolved_count, probability, rule_score, risk, signals_json, weekly_json,
  source, created_at, updated_at
`;

const CUSTOMER_PLACEHOLDERS = Array.from({ length: 33 }, () => "?").join(", ");

function nowIso() {
  return new Date().toISOString();
}

function rowToCustomer(row) {
  return {
    id: row.id,
    name: row.name || "",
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
    scored.name || "",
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
      name = ?, package_type = ?, coach_id = ?, personal_training = ?, preferred_visits_per_week = ?,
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
    scored.name || "",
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

function updateCustomerName(db, customerId, name) {
  const result = db.prepare("UPDATE customers SET name = ?, updated_at = ? WHERE id = ?")
    .run(name, nowIso(), customerId);
  if (result.changes === 0) return null;
  return getCustomer(db, customerId);
}

function deleteCustomerRecord(db, customerId) {
  return db.prepare("DELETE FROM customers WHERE id = ?").run(customerId).changes > 0;
}

module.exports = {
  rowToCustomer,
  nextCustomerId,
  listCoaches,
  getCustomer,
  insertCustomer,
  updateCustomerRecord,
  updateCustomerName,
  deleteCustomerRecord,
};

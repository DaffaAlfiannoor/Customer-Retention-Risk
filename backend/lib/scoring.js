// Logistic-regression scoring ported from backend/scoring_service.py.
// The model artifact was exported to model.json once by scripts/export_model_json.py.

const model = require("../model.json");

const AI_SERVICE_URL = (process.env.AI_SERVICE_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
const ACTIVE_BELOW = 0.5;
const AT_RISK_ABOVE = 0.75;

// Keep in sync with scoring.py SIGNAL_RULES.
const SIGNAL_RULES = [
  { key: "low_attendance", label: "Attendance below 60%", field: "attendanceRate", test: (v) => v < 0.6 },
  { key: "low_recent_attendance", label: "Recent attendance below 60%", field: "recentAttendanceRate", test: (v) => v < 0.6 },
  { key: "negative_trend", label: "Attendance trend is negative", field: "attendanceTrend", test: (v) => v < 0 },
  { key: "absence_streak", label: "3+ consecutive absences", field: "maxConsecutiveAbsences", test: (v) => v >= 3 },
  { key: "no_recent_visit", label: "No visit for 7+ days", field: "daysSinceLastVisit", test: (v) => v >= 7 },
  { key: "low_package_usage", label: "Package usage below 45%", field: "packageUsageRatio", test: (v) => v < 0.45 },
  { key: "high_reschedule", label: "Reschedule rate above 8%", field: "rescheduleRate", test: (v) => v > 0.08 },
  { key: "many_admin_contacts", label: "3+ admin contacts", field: "adminContactCount", test: (v) => v >= 3 },
];

function round3(value) {
  return Math.round(value * 1000) / 1000;
}

function riskTier(probability) {
  if (probability >= AT_RISK_ABOVE) return "At risk";
  if (probability >= ACTIVE_BELOW) return "Need attention";
  return "Active";
}

function scoreCustomer(record) {
  let z = model.intercept;
  model.numericFeatures.forEach((field, index) => {
    z += model.coef[index] * ((record[field] - model.mean[index]) / model.scale[index]);
  });

  const offset = model.numericFeatures.length;
  model.categories.forEach((category, index) => {
    z += model.coef[offset + index] * (record.packageType === category ? 1 : 0);
  });

  const probability = round3(1 / (1 + Math.exp(-z)));
  const signals = computeSignals(record);

  return {
    ...record,
    probability,
    ruleScore: signals.length,
    risk: riskTier(probability),
    signals,
  };
}

function computeSignals(record) {
  return SIGNAL_RULES
    .filter((rule) => rule.test(record[rule.field]))
    .map((rule) => ({ key: rule.key, label: rule.label, value: round3(record[rule.field]) }));
}

async function scoreCustomerViaApi(record) {
  const signals = computeSignals(record);
  try {
    const response = await fetch(`${AI_SERVICE_URL}/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        attendanceRate: record.attendanceRate,
        recentAttendanceRate: record.recentAttendanceRate,
        attendedSessions: record.attendedSessions,
        missedSessions: record.missedSessions,
        visitFrequency: record.visitFrequency,
        attendanceTrend: record.attendanceTrend,
        maxConsecutiveAbsences: record.maxConsecutiveAbsences,
        daysSinceLastVisit: record.daysSinceLastVisit,
        packageUsageRatio: record.packageUsageRatio,
        daysToPackageExpiry: record.daysToPackageExpiry,
        renewalCount: record.renewalCount,
        rescheduleCount: record.rescheduleCount,
        rescheduleRate: record.rescheduleRate,
        adminContactCount: record.adminContactCount,
        inboundContactCount: record.inboundContactCount,
        outboundContactCount: record.outboundContactCount,
        noResponseCount: record.noResponseCount,
        followUpCount: record.followUpCount,
        resolvedCount: record.resolvedCount,
        packageType: record.packageType,
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok) {
      const payload = await response.json();
      if (typeof payload.probability === "number" && typeof payload.risk === "string") {
        return {
          ...record,
          probability: round3(payload.probability),
          ruleScore: signals.length,
          risk: payload.risk,
          signals,
        };
      }
    }
  } catch (err) {
    console.warn(`FastAPI /predict unreachable (${err.message}); using local model.json fallback.`);
  }
  return scoreCustomer(record);
}

module.exports = { ACTIVE_BELOW, AT_RISK_ABOVE, SIGNAL_RULES, round3, riskTier, scoreCustomer, scoreCustomerViaApi };

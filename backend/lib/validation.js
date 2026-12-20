const Joi = require("joi");
const { round3 } = require("./scoring");

class ValidationError extends Error {
  constructor(message, field) {
    super(message);
    this.name = "ValidationError";
    this.field = field;
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

const VALID_PACKAGES = ["Monthly", "Quarterly", "Annual"];
const OBSERVATION_WEEKS = 85 / 7; // Jan 6, 2025 -> Mar 31, 2025, same as scoring_service.py

const NUMERIC_KEYS = [
  "preferredVisitsPerWeek",
  "attendedSessions",
  "missedSessions",
  "recentAttendanceRate",
  "maxConsecutiveAbsences",
  "daysSinceLastVisit",
  "packageUsageRatio",
  "daysToPackageExpiry",
  "renewalCount",
  "rescheduleCount",
  "adminContactCount",
  "noResponseCount",
  "attendanceRate",
  "visitFrequency",
  "attendanceTrend",
  "rescheduleRate",
  "inboundContactCount",
  "outboundContactCount",
  "followUpCount",
  "resolvedCount",
];

// Schema validation uses Joi; derived features and cross-field rules are applied below.
const schema = Joi.object({
  id: Joi.string().max(40).allow(""),
  name: Joi.string().max(80).allow(""),
  packageType: Joi.string().valid(...VALID_PACKAGES),
  coachId: Joi.string().max(40),
  personalTraining: Joi.boolean().default(false),
  preferredVisitsPerWeek: Joi.number().integer().min(1).max(7).default(2),
  attendedSessions: Joi.number().integer().min(0).max(500).default(0),
  missedSessions: Joi.number().integer().min(0).max(500).default(0),
  recentAttendanceRate: Joi.number().min(0).max(1).default(0.65),
  maxConsecutiveAbsences: Joi.number().integer().min(0).max(100).default(0),
  daysSinceLastVisit: Joi.number().integer().min(0).max(365).default(0),
  packageUsageRatio: Joi.number().min(0).max(1).default(0.5),
  daysToPackageExpiry: Joi.number().integer().min(0).max(365).default(14),
  renewalCount: Joi.number().integer().min(0).max(50).default(0),
  rescheduleCount: Joi.number().integer().min(0).max(200).default(0),
  adminContactCount: Joi.number().integer().min(0).max(100).default(0),
  noResponseCount: Joi.number().integer().min(0).max(100).default(0),
  attendanceRate: Joi.number().min(0).max(1),
  visitFrequency: Joi.number().min(0).max(21),
  attendanceTrend: Joi.number().min(-1).max(1),
  rescheduleRate: Joi.number().min(0).max(1),
  inboundContactCount: Joi.number().integer().min(0).max(100),
  outboundContactCount: Joi.number().integer().min(0).max(100),
  followUpCount: Joi.number().integer().min(0).max(100),
  resolvedCount: Joi.number().integer().min(0).max(100),
}).unknown(true);

const loginSchema = Joi.object({
  username: Joi.string().trim().min(1).max(60).required(),
  password: Joi.string().min(1).max(200).required(),
});

function validateLoginPayload(payload) {
  if (!isPlainObject(payload)) {
    throw new ValidationError("Request body must be a JSON object.");
  }
  const { error, value } = loginSchema.validate(payload, { abortEarly: true });
  if (error) {
    const detail = error.details[0];
    throw new ValidationError(detail.message, detail.path[0] ?? detail.context?.key);
  }
  return { username: value.username, password: value.password };
}

function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

// Python's round() is half-to-even; this only matters for exact .5 cases.
function pyRound(value) {
  const floor = Math.floor(value);
  const diff = value - floor;
  if (diff < 0.5) return floor;
  if (diff > 0.5) return floor + 1;
  return floor % 2 === 0 ? floor : floor + 1;
}

function toWeeklyCount(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    throw new ValidationError("weekly values must be numbers.", "weekly");
  }
  return Math.max(0, Math.trunc(number));
}

function normalizeCustomerPayload(payload, { requireId = false } = {}) {
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new ValidationError("Request body must be a JSON object.");
  }

  const raw = { ...payload };

  // Python treats null and "" as "use the default" for numeric fields.
  for (const key of NUMERIC_KEYS) {
    if (raw[key] === null || raw[key] === "") delete raw[key];
  }
  if (raw.personalTraining === null) delete raw.personalTraining;
  else if (raw.personalTraining !== undefined) {
    // Match Python's bool(payload.get(...)), including "false" being truthy.
    raw.personalTraining = Boolean(raw.personalTraining);
  }

  raw.id = payload.id == null ? "" : String(payload.id).trim();
  if (requireId && !raw.id) {
    throw new ValidationError("Customer ID is required.", "id");
  }

  if (payload.packageType == null || payload.packageType === "") {
    raw.packageType = "Monthly";
  } else {
    raw.packageType = String(payload.packageType).trim();
  }

  if (payload.coachId == null || payload.coachId === "") {
    raw.coachId = "COACH-001";
  } else {
    const coachId = String(payload.coachId).trim();
    if (!coachId) {
      throw new ValidationError("coachId is required and must be 40 characters or fewer.", "coachId");
    }
    raw.coachId = coachId;
  }

  const { error, value } = schema.validate(raw, { convert: true, abortEarly: true });
  if (error) {
    const detail = error.details[0];
    throw new ValidationError(detail.message, detail.path[0] ?? detail.context?.key);
  }

  const adminContactCount = value.adminContactCount;
  const noResponseCount = value.noResponseCount;
  if (noResponseCount > adminContactCount) {
    throw new ValidationError("noResponseCount cannot exceed adminContactCount.", "noResponseCount");
  }

  const totalSessions = value.attendedSessions + value.missedSessions;
  const defaultAttendanceRate = totalSessions > 0 ? value.attendedSessions / totalSessions : 0;
  const attendanceRate = value.attendanceRate ?? defaultAttendanceRate;
  const recentAttendanceRate = value.recentAttendanceRate;
  const defaultVisitFrequency = value.attendedSessions / OBSERVATION_WEEKS;
  const visitFrequency = value.visitFrequency ?? defaultVisitFrequency;
  const defaultAttendanceTrend = clamp(recentAttendanceRate - attendanceRate, -1, 1);
  const attendanceTrend = value.attendanceTrend ?? defaultAttendanceTrend;
  const defaultRescheduleRate = totalSessions > 0
    ? Math.min(value.rescheduleCount / totalSessions, 1)
    : 0;
  const rescheduleRate = value.rescheduleRate ?? defaultRescheduleRate;

  const defaultOutbound = Math.min(
    adminContactCount,
    Math.max(noResponseCount, pyRound(adminContactCount * 0.5)),
  );
  const defaultInbound = Math.max(adminContactCount - defaultOutbound, 0);
  const hasInbound = value.inboundContactCount !== undefined;
  const hasOutbound = value.outboundContactCount !== undefined;
  let inboundContactCount;
  let outboundContactCount;

  if (hasInbound && hasOutbound) {
    inboundContactCount = value.inboundContactCount;
    outboundContactCount = value.outboundContactCount;
  } else if (hasOutbound) {
    outboundContactCount = value.outboundContactCount;
    if (outboundContactCount > adminContactCount) {
      throw new ValidationError(
        `outboundContactCount must be at most ${adminContactCount}.`,
        "outboundContactCount",
      );
    }
    inboundContactCount = Math.max(adminContactCount - outboundContactCount, 0);
  } else if (hasInbound) {
    inboundContactCount = value.inboundContactCount;
    if (inboundContactCount > adminContactCount) {
      throw new ValidationError(
        `inboundContactCount must be at most ${adminContactCount}.`,
        "inboundContactCount",
      );
    }
    outboundContactCount = Math.max(adminContactCount - inboundContactCount, 0);
  } else {
    inboundContactCount = defaultInbound;
    outboundContactCount = defaultOutbound;
  }

  const remainingOutcomes = Math.max(adminContactCount - noResponseCount, 0);
  const followUpCount = value.followUpCount ?? 0;
  if (followUpCount > adminContactCount) {
    throw new ValidationError(`followUpCount must be at most ${adminContactCount}.`, "followUpCount");
  }
  const defaultResolved = Math.max(remainingOutcomes - followUpCount, 0);
  const resolvedCount = value.resolvedCount ?? defaultResolved;
  if (resolvedCount > adminContactCount) {
    throw new ValidationError(`resolvedCount must be at most ${adminContactCount}.`, "resolvedCount");
  }
  if (noResponseCount + followUpCount + resolvedCount > adminContactCount) {
    throw new ValidationError(
      "Sum of noResponseCount, followUpCount, and resolvedCount cannot exceed adminContactCount.",
      "followUpCount",
    );
  }

  const rawWeekly = payload.weekly;
  let weekly;
  if (
    rawWeekly
    && typeof rawWeekly === "object"
    && Array.isArray(rawWeekly.attended)
    && Array.isArray(rawWeekly.scheduled)
    && rawWeekly.attended.length === 6
    && rawWeekly.scheduled.length === 6
  ) {
    weekly = {
      attended: rawWeekly.attended.map(toWeeklyCount),
      scheduled: rawWeekly.scheduled.map(toWeeklyCount),
    };
  } else {
    const scheduled = Array.from({ length: 6 }, () => Math.max(1, value.preferredVisitsPerWeek));
    const attended = scheduled.map((sessions, week) => {
      const rate = week < 2 ? attendanceRate : recentAttendanceRate;
      return Math.max(0, Math.min(sessions, pyRound(sessions * clamp(rate, 0, 1))));
    });
    weekly = { attended, scheduled };
  }

  return {
    id: value.id,
    name: raw.name == null ? "" : String(raw.name).trim(),
    packageType: value.packageType,
    coachId: value.coachId,
    personalTraining: Boolean(value.personalTraining),
    preferredVisitsPerWeek: value.preferredVisitsPerWeek,
    attendanceRate: round3(attendanceRate),
    recentAttendanceRate: round3(recentAttendanceRate),
    attendanceTrend: round3(attendanceTrend),
    attendedSessions: value.attendedSessions,
    missedSessions: value.missedSessions,
    visitFrequency: round3(visitFrequency),
    maxConsecutiveAbsences: value.maxConsecutiveAbsences,
    daysSinceLastVisit: value.daysSinceLastVisit,
    packageUsageRatio: round3(value.packageUsageRatio),
    daysToPackageExpiry: value.daysToPackageExpiry,
    renewalCount: value.renewalCount,
    rescheduleCount: value.rescheduleCount,
    rescheduleRate: round3(rescheduleRate),
    adminContactCount,
    inboundContactCount,
    outboundContactCount,
    noResponseCount,
    followUpCount,
    resolvedCount,
    weekly,
  };
}

module.exports = {
  ValidationError,
  VALID_PACKAGES,
  isPlainObject,
  normalizeCustomerPayload,
  validateLoginPayload,
};

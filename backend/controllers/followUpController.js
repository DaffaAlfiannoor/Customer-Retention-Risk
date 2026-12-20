const { ValidationError, isPlainObject } = require("../lib/validation");
const { upsertFollowUp } = require("../models/followUpModel");
const { getCustomer } = require("../models/customerModel");

const AI_SERVICE_URL = (process.env.AI_SERVICE_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");

function fillName(draft, name) {
  const clean = (name || "").trim();
  if (clean) return draft.replaceAll("{nama}", clean);
  return draft.replace(/Kak\s*\{nama\}/g, "Kak").replaceAll("{nama}", "");
}

function fallbackDraftForCustomer(customer) {
  if (customer.risk === "At risk") {
    return (
      "Halo Kak {nama}, kami dari Gymnasyum. Kami melihat kehadiran Kakak belakangan ini cukup berkurang " +
      "dan ingin memastikan semuanya baik-baik saja. Jika ada kendala jadwal atau hal lain, " +
      "kami siap membantu mengatur ulang sesi atau membahas program yang lebih cocok. " +
      "Boleh kami bantu hari ini?"
    );
  }
  return (
    "Halo Kak {nama}, kami dari Gymnasyum. Kami melihat jadwal latihan Kakak belakangan ini " +
    "agak berkurang. Apakah ada kendala yang bisa kami bantu, misalnya penyesuaian jadwal sesi? " +
    "Kabari kami ya, supaya latihan Kakak tetap nyaman dan berjalan sesuai target."
  );
}

function update(req, res, next) {
  try {
    const customerId = req.params.customerId;
    const raw = req.body;
    if (!isPlainObject(raw)) {
      throw new ValidationError("Request body must be a JSON object.");
    }
    const draft = Object.prototype.hasOwnProperty.call(raw, "draft") ? raw.draft : undefined;
    const reviewed = Object.prototype.hasOwnProperty.call(raw, "reviewed") ? raw.reviewed : undefined;
    if (draft !== undefined && draft !== null && typeof draft !== "string") {
      throw new ValidationError("draft must be a string.", "draft");
    }
    if (reviewed !== undefined && reviewed !== null && typeof reviewed !== "boolean") {
      throw new ValidationError("reviewed must be a boolean.", "reviewed");
    }
    const saved = upsertFollowUp(req.app.locals.db, customerId, { draft, reviewed });
    if (!saved) {
      return res.status(404).json({ error: `Customer '${customerId}' not found.` });
    }
    return res.json(saved);
  } catch (error) {
    return next(error);
  }
}

async function generate(req, res, next) {
  try {
    const db = req.app.locals.db;
    const customerId = req.params.customerId;
    const customer = getCustomer(db, customerId);
    if (!customer) {
      return res.status(404).json({ error: `Customer '${customerId}' not found.` });
    }

    let aiResponse;
    try {
      aiResponse = await fetch(`${AI_SERVICE_URL}/generate-follow-up`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tier: customer.risk,
          signals: customer.signals || [],
          packageType: customer.packageType,
          metrics: {
            attendanceRate: customer.attendanceRate,
            recentAttendanceRate: customer.recentAttendanceRate,
            daysSinceLastVisit: customer.daysSinceLastVisit,
            packageUsageRatio: customer.packageUsageRatio,
            daysToPackageExpiry: customer.daysToPackageExpiry,
            rescheduleCount: customer.rescheduleCount,
            noResponseCount: customer.noResponseCount,
          },
          useLlm: true,
        }),
        signal: AbortSignal.timeout(20000),
      });
    } catch (err) {
      return res.status(503).json({
        error: `FastAPI AI service unreachable at ${AI_SERVICE_URL}: ${err.message}`,
      });
    }

    const payload = await aiResponse.json().catch(() => ({}));
    if (!aiResponse.ok) {
      const detail = payload.detail || payload.error || `AI service returned status ${aiResponse.status}.`;
      return res.status(aiResponse.status >= 500 ? 502 : aiResponse.status).json({ error: detail });
    }

    const draft = typeof payload.draft === "string" ? fillName(payload.draft.trim(), customer.name) : "";
    if (!draft) {
      return res.status(502).json({ error: "AI service returned an empty draft." });
    }

    const source = payload.source || "gemini";
    const saved = upsertFollowUp(db, customerId, { draft });
    return res.json({ ...saved, source });
  } catch (error) {
    return next(error);
  }
}

module.exports = { update, generate, fillName };

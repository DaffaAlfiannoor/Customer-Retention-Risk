const { ValidationError, isPlainObject, normalizeCustomerPayload } = require("../lib/validation");
const { scoreCustomerViaApi } = require("../lib/scoring");
const customerModel = require("../models/customerModel");

function nextId(req, res) {
  const db = req.app.locals.db;
  res.json({
    nextId: customerModel.nextCustomerId(db),
    coaches: customerModel.listCoaches(db),
  });
}

async function previewScore(req, res, next) {
  try {
    const normalized = normalizeCustomerPayload(req.body);
    const scored = await scoreCustomerViaApi(normalized);
    res.json({
      probability: scored.probability,
      risk: scored.risk,
      ruleScore: scored.ruleScore,
      signals: scored.signals,
      derived: {
        attendanceRate: scored.attendanceRate,
        visitFrequency: scored.visitFrequency,
        attendanceTrend: scored.attendanceTrend,
        rescheduleRate: scored.rescheduleRate,
        inboundContactCount: scored.inboundContactCount,
        outboundContactCount: scored.outboundContactCount,
        followUpCount: scored.followUpCount,
        resolvedCount: scored.resolvedCount,
      },
    });
  } catch (error) {
    next(error);
  }
}

async function create(req, res, next) {
  try {
    const db = req.app.locals.db;
    const normalized = normalizeCustomerPayload(req.body);
    if (!normalized.id) {
      normalized.id = customerModel.nextCustomerId(db);
    }
    const scored = await scoreCustomerViaApi(normalized);
    try {
      const created = customerModel.insertCustomer(db, scored, "manual");
      res.status(201).json({ customer: created });
    } catch (error) {
      if (error.code === "DUPLICATE_ID") {
        return res.status(409).json({ error: error.message, field: "id" });
      }
      throw error;
    }
  } catch (error) {
    next(error);
  }
}

async function update(req, res, next) {
  try {
    const db = req.app.locals.db;
    const customerId = req.params.customerId;
    const existing = customerModel.getCustomer(db, customerId);
    if (!existing) {
      return res.status(404).json({ error: `Customer '${customerId}' not found.` });
    }
    if (!isPlainObject(req.body)) {
      throw new ValidationError("Request body must be a JSON object.");
    }
    // Name-only update keeps stored metrics and weekly history untouched.
    if (Object.keys(req.body).length === 1 && Object.hasOwn(req.body, "name")) {
      if (typeof req.body.name !== "string" || req.body.name.trim().length > 80) {
        throw new ValidationError("name must be a string of at most 80 characters.", "name");
      }
      const renamed = customerModel.updateCustomerName(db, customerId, req.body.name.trim());
      return res.json({ customer: renamed });
    }
    const merged = { ...req.body, id: customerId };
    if (merged.name === undefined) merged.name = existing.name;
    const normalized = normalizeCustomerPayload(merged, { requireId: true });
    const scored = await scoreCustomerViaApi(normalized);
    const updated = customerModel.updateCustomerRecord(db, customerId, scored);
    if (!updated) {
      return res.status(404).json({ error: `Customer '${customerId}' not found.` });
    }
    return res.json({ customer: updated });
  } catch (error) {
    return next(error);
  }
}

function remove(req, res) {
  const customerId = req.params.customerId;
  const deleted = customerModel.deleteCustomerRecord(req.app.locals.db, customerId);
  if (!deleted) {
    return res.status(404).json({ error: `Customer '${customerId}' not found.` });
  }
  return res.json({ deleted: customerId });
}

module.exports = { nextId, previewScore, create, update, remove };

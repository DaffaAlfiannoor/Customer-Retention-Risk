const { ValidationError, isPlainObject } = require("../lib/validation");
const { upsertFollowUp } = require("../models/followUpModel");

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

module.exports = { update };

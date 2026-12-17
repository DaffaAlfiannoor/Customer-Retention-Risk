const express = require("express");
const cors = require("cors");
const dbLib = require("./lib/db");
const { ValidationError, normalizeCustomerPayload } = require("./lib/validation");
const { scoreCustomer } = require("./lib/scoring");

const AI_SERVICE_URL = (process.env.AI_SERVICE_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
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

function createApp({
  dbPath = process.env.GYMNASYUM_DB_PATH || dbLib.DEFAULT_DB_PATH,
  corsOrigin = process.env.CORS_ORIGIN || "*",
} = {}) {
  const app = express();
  const db = dbLib.openDatabase(dbPath);
  dbLib.initDatabase(db);
  app.locals.db = db;
  app.locals.dbPath = dbPath;

  app.use(cors({
    origin: corsOrigin,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type"],
  }));
  app.use(express.json({ limit: "1mb" }));

  const api = express.Router();

  api.get("/health", (req, res) => {
    const payload = dbLib.fetchDatasetPayload(db);
    res.json({
      status: "ok",
      modelName: payload.meta.modelName,
      totalCustomers: payload.meta.totalCustomers,
      dbPath,
    });
  });

  api.get("/dataset", (req, res) => {
    res.json(dbLib.fetchDatasetPayload(db));
  });

  api.get("/customers/next-id", (req, res) => {
    res.json({
      nextId: dbLib.nextCustomerId(db),
      coaches: dbLib.listCoaches(db),
    });
  });

  api.post("/customers/preview-score", (req, res, next) => {
    try {
      const normalized = normalizeCustomerPayload(req.body);
      const scored = scoreCustomer(normalized);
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
  });

  api.post("/customers", (req, res, next) => {
    try {
      const normalized = normalizeCustomerPayload(req.body);
      if (!normalized.id) {
        normalized.id = dbLib.nextCustomerId(db);
      }
      const scored = scoreCustomer(normalized);
      try {
        const created = dbLib.insertCustomer(db, scored, "manual");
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
  });

  api.put("/customers/:customerId", (req, res, next) => {
    try {
      const customerId = req.params.customerId;
      const existing = dbLib.getCustomer(db, customerId);
      if (!existing) {
        return res.status(404).json({ error: `Customer '${customerId}' not found.` });
      }
      if (!isPlainObject(req.body)) {
        throw new ValidationError("Request body must be a JSON object.");
      }
      const merged = { ...req.body, id: customerId };
      const normalized = normalizeCustomerPayload(merged, { requireId: true });
      const scored = scoreCustomer(normalized);
      const updated = dbLib.updateCustomerRecord(db, customerId, scored);
      if (!updated) {
        return res.status(404).json({ error: `Customer '${customerId}' not found.` });
      }
      return res.json({ customer: updated });
    } catch (error) {
      return next(error);
    }
  });

  api.delete("/customers/:customerId", (req, res) => {
    const customerId = req.params.customerId;
    const deleted = dbLib.deleteCustomerRecord(db, customerId);
    if (!deleted) {
      return res.status(404).json({ error: `Customer '${customerId}' not found.` });
    }
    return res.json({ deleted: customerId });
  });

  api.put("/follow-ups/:customerId", (req, res, next) => {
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
      const saved = dbLib.upsertFollowUp(db, customerId, { draft, reviewed });
      if (!saved) {
        return res.status(404).json({ error: `Customer '${customerId}' not found.` });
      }
      return res.json(saved);
    } catch (error) {
      return next(error);
    }
  });

  api.post("/follow-ups/:customerId/generate", async (req, res, next) => {
    try {
      const customerId = req.params.customerId;
      const customer = dbLib.getCustomer(db, customerId);
      if (!customer) {
        return res.status(404).json({ error: `Customer '${customerId}' not found.` });
      }

      let draft = "";
      let source = "template-fallback";
      try {
        const aiResponse = await fetch(`${AI_SERVICE_URL}/generate-follow-up`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tier: customer.risk,
            signals: customer.signals || [],
            packageType: customer.packageType,
            useLlm: true,
          }),
          signal: AbortSignal.timeout(15000),
        });
        if (aiResponse.ok) {
          const payload = await aiResponse.json();
          if (typeof payload.draft === "string" && payload.draft.trim()) {
            draft = payload.draft.trim();
            source = payload.source || "fastapi";
          }
        }
      } catch (err) {
        console.warn(`AI service unreachable (${err.message}); using template fallback.`);
      }

      if (!draft) {
        draft = fallbackDraftForCustomer(customer);
      }

      const saved = dbLib.upsertFollowUp(db, customerId, { draft });
      return res.json({ ...saved, source });
    } catch (error) {
      return next(error);
    }
  });

  // /api/v1 is the canonical versioned API; /api is kept for the currently deployed frontend.
  app.use("/api/v1", api);
  app.use("/api", api);

  app.use((req, res) => {
    res.status(404).json({ error: "Not found." });
  });

  app.use((error, req, res, next) => {
    if (error instanceof ValidationError) {
      const body = { error: error.message };
      if (error.field) body.field = error.field;
      return res.status(400).json(body);
    }
    if (error.type === "entity.parse.failed") {
      return res.status(400).json({ error: "Request body must be valid JSON." });
    }
    console.error(error);
    return res.status(500).json({ error: "Internal server error." });
  });

  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 5000);
  const app = createApp();
  app.listen(port, "0.0.0.0", () => {
    console.log(`Gymnasyum Pulse API listening on port ${port}`);
  });
}

module.exports = { createApp };

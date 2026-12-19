const express = require("express");
const cors = require("cors");
const dbLib = require("./models/db");
const { ValidationError } = require("./lib/validation");
const { seedAdmin } = require("./lib/auth");
const apiRoutes = require("./routes/api.routes");

function createApp({
  dbPath = process.env.GYMNASYUM_DB_PATH || dbLib.DEFAULT_DB_PATH,
  corsOrigin = process.env.CORS_ORIGIN || "*",
  adminUsername = process.env.ADMIN_USERNAME || "admin",
  adminPassword = process.env.ADMIN_PASSWORD || "",
  cookieSecure = process.env.COOKIE_SECURE === "true",
  cookieSameSite = (process.env.COOKIE_SAMESITE || "lax").toLowerCase(),
} = {}) {
  if (!["lax", "strict", "none"].includes(cookieSameSite)) {
    throw new Error("COOKIE_SAMESITE must be lax, strict, or none.");
  }
  if (cookieSameSite === "none" && !cookieSecure) {
    throw new Error("COOKIE_SAMESITE=none requires COOKIE_SECURE=true.");
  }
  if (cookieSameSite === "none" && corsOrigin === "*") {
    throw new Error("COOKIE_SAMESITE=none requires an explicit CORS_ORIGIN (not *).");
  }

  const app = express();
  const db = dbLib.openDatabase(dbPath);
  try {
    dbLib.initDatabase(db);
    seedAdmin(db, adminUsername, adminPassword);
  } catch (error) {
    db.close();
    throw error;
  }
  app.locals.db = db;
  app.locals.dbPath = dbPath;
  app.locals.cookieSecure = cookieSecure;
  app.locals.cookieSameSite = cookieSameSite;

  app.use(cors({
    origin: corsOrigin,
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type"],
  }));
  app.use(express.json({ limit: "1mb" }));

  // /api/v1 is the canonical versioned API; /api is kept for the currently deployed frontend.
  app.use("/api/v1", apiRoutes);
  app.use("/api", apiRoutes);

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

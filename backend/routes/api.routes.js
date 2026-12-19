const express = require("express");
const systemController = require("../controllers/systemController");
const customerController = require("../controllers/customerController");
const followUpController = require("../controllers/followUpController");
const authController = require("../controllers/authController");
const { requireAuth } = require("../lib/auth");

const api = express.Router();

api.get("/health", systemController.health);
api.post("/auth/login", authController.login);
api.post("/auth/logout", authController.logout);

api.use(requireAuth);

api.get("/auth/me", authController.me);
api.get("/dataset", systemController.dataset);

api.get("/customers/next-id", customerController.nextId);
api.post("/customers/preview-score", customerController.previewScore);
api.post("/customers", customerController.create);
api.put("/customers/:customerId", customerController.update);
api.delete("/customers/:customerId", customerController.remove);

api.put("/follow-ups/:customerId", followUpController.update);
api.post("/follow-ups/:customerId/generate", followUpController.generate);

module.exports = api;

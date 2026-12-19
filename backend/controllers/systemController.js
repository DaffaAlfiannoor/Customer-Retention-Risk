const { fetchDatasetPayload } = require("../models/datasetModel");

function health(req, res) {
  const db = req.app.locals.db;
  const payload = fetchDatasetPayload(db);
  res.json({
    status: "ok",
    modelName: payload.meta.modelName,
    totalCustomers: payload.meta.totalCustomers,
    dbPath: req.app.locals.dbPath,
  });
}

function dataset(req, res) {
  res.json(fetchDatasetPayload(req.app.locals.db));
}

module.exports = { health, dataset };

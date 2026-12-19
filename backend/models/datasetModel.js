const { ACTIVE_BELOW, AT_RISK_ABOVE } = require("../lib/scoring");
const { rowToCustomer } = require("./customerModel");

function computeCohortAttendance(customers, fallbackAttendance) {
  if (customers.length === 0) return [0, 0, 0, 0, 0, 0];
  const series = [];
  for (let week = 0; week < 6; week += 1) {
    const attended = customers.reduce((sum, customer) => sum + customer.weekly.attended[week], 0);
    const scheduled = customers.reduce((sum, customer) => sum + customer.weekly.scheduled[week], 0);
    if (scheduled > 0) {
      series.push(Math.round((attended / scheduled) * 1000) / 10);
    } else {
      series.push(fallbackAttendance[week] ?? 0);
    }
  }
  return series;
}

function fetchDatasetPayload(db) {
  const metaRows = {};
  for (const row of db.prepare("SELECT key, value FROM dataset_meta").all()) {
    metaRows[row.key] = row.value;
  }
  const customerRows = db.prepare("SELECT * FROM customers ORDER BY probability DESC, id ASC").all();
  const followupRows = db.prepare("SELECT customer_id, draft, reviewed FROM follow_ups").all();

  const customers = customerRows.map(rowToCustomer);
  const coaches = [...new Set(customers.map((customer) => customer.coachId).filter(Boolean))].sort();
  const drafts = {};
  const reviewed = {};
  for (const item of followupRows) {
    if (item.draft) drafts[item.customer_id] = item.draft;
    if (item.reviewed) reviewed[item.customer_id] = true;
  }

  const storedWeekly = JSON.parse(
    metaRows.weekly
      || '{"labels":["W1","W2","W3","W4","W5","W6"],"attendance":[0,0,0,0,0,0],"reschedules":[0,0,0,0,0,0]}',
  );
  const weekly = {
    labels: storedWeekly.labels,
    attendance: computeCohortAttendance(customers, storedWeekly.attendance || []),
    reschedules: storedWeekly.reschedules,
  };

  const modelName = metaRows.modelName || "Logistic Regression (risk_model.joblib)";
  return {
    meta: {
      cutoff: metaRows.cutoff || "2025-03-31",
      horizon: metaRows.horizon || "2025-04-01..2025-04-27",
      totalCustomers: customers.length,
      scoring: metaRows.scoring || `${modelName} probability (live API)`,
      modelName,
      modelMetrics: JSON.parse(metaRows.modelMetrics || "{}"),
      thresholds: JSON.parse(
        metaRows.thresholds
          || JSON.stringify({ activeBelow: ACTIVE_BELOW, atRiskAbove: AT_RISK_ABOVE }),
      ),
      weekly,
    },
    customers,
    drafts,
    reviewed,
    coaches,
  };
}

module.exports = { computeCohortAttendance, fetchDatasetPayload };

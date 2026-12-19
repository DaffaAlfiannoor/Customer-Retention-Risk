function nowIso() {
  return new Date().toISOString();
}

function upsertFollowUp(db, customerId, { draft, reviewed } = {}) {
  const exists = db.prepare("SELECT 1 AS found FROM customers WHERE id = ?").get(customerId);
  if (!exists) return null;

  const current = db.prepare(
    "SELECT draft, reviewed FROM follow_ups WHERE customer_id = ?",
  ).get(customerId);
  const nextDraft = (draft === undefined || draft === null) && current
    ? current.draft
    : (draft || "");
  const nextReviewed = (reviewed === undefined || reviewed === null) && current
    ? Boolean(current.reviewed)
    : Boolean(reviewed);

  if (!nextDraft && !nextReviewed) {
    db.prepare("DELETE FROM follow_ups WHERE customer_id = ?").run(customerId);
  } else {
    db.prepare(
      `INSERT INTO follow_ups (customer_id, draft, reviewed, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(customer_id) DO UPDATE SET
         draft = excluded.draft,
         reviewed = excluded.reviewed,
         updated_at = excluded.updated_at`,
    ).run(customerId, nextDraft, nextReviewed ? 1 : 0, nowIso());
  }

  return { customerId, draft: nextDraft, reviewed: nextReviewed };
}

module.exports = { upsertFollowUp };

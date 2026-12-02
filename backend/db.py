"""SQLite persistence and one-time seeding from data_science artifacts."""

from __future__ import annotations

import json
import re
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pandas as pd
from sklearn.metrics import average_precision_score, f1_score, precision_score, recall_score, roc_auc_score

from scoring_service import (
    ACTIVE_BELOW,
    AT_RISK_ABOVE,
    CUTOFF,
    DATA_SCIENCE_DIR,
    HORIZON,
    SIGNAL_RULES,
    WEEKS,
    load_model_artifact,
    risk_tier,
)

DEFAULT_DB_PATH = Path(__file__).resolve().parent / "data" / "gymnasyum.db"
ID_PATTERN = re.compile(r"^CUST-(\d+)$", re.IGNORECASE)

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS dataset_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  package_type TEXT NOT NULL,
  coach_id TEXT NOT NULL,
  personal_training INTEGER NOT NULL DEFAULT 0,
  preferred_visits_per_week INTEGER NOT NULL DEFAULT 2,
  attendance_rate REAL NOT NULL,
  recent_attendance_rate REAL NOT NULL,
  attendance_trend REAL NOT NULL,
  attended_sessions INTEGER NOT NULL,
  missed_sessions INTEGER NOT NULL,
  visit_frequency REAL NOT NULL,
  max_consecutive_absences INTEGER NOT NULL,
  days_since_last_visit INTEGER NOT NULL,
  package_usage_ratio REAL NOT NULL,
  days_to_package_expiry INTEGER NOT NULL,
  renewal_count INTEGER NOT NULL,
  reschedule_count INTEGER NOT NULL,
  reschedule_rate REAL NOT NULL,
  admin_contact_count INTEGER NOT NULL,
  inbound_contact_count INTEGER NOT NULL,
  outbound_contact_count INTEGER NOT NULL,
  no_response_count INTEGER NOT NULL,
  follow_up_count INTEGER NOT NULL,
  resolved_count INTEGER NOT NULL,
  probability REAL NOT NULL,
  rule_score INTEGER NOT NULL,
  risk TEXT NOT NULL,
  signals_json TEXT NOT NULL,
  weekly_json TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'seed',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS follow_ups (
  customer_id TEXT PRIMARY KEY REFERENCES customers(id) ON DELETE CASCADE,
  draft TEXT NOT NULL DEFAULT '',
  reviewed INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
"""


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def get_connection(db_path: Path = DEFAULT_DB_PATH) -> sqlite3.Connection:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def _weekly_counts(sessions: pd.DataFrame) -> pd.DataFrame:
    in_window = sessions[sessions["scheduled_at"] <= CUTOFF].copy()
    week = (CUTOFF - in_window["scheduled_at"]).dt.days // 7
    in_window = in_window[week < WEEKS].assign(week=week[week < WEEKS])
    attended = (
        in_window[in_window["status"] == "attended"]
        .groupby(["customer_id", "week"]).size().unstack(fill_value=0)
        .reindex(columns=range(WEEKS), fill_value=0)
    )
    scheduled = (
        in_window.groupby(["customer_id", "week"]).size().unstack(fill_value=0)
        .reindex(columns=range(WEEKS), fill_value=0)
    )
    order = list(range(WEEKS))[::-1]
    return pd.concat({"attended": attended[order], "scheduled": scheduled[order]}, axis=1).fillna(0)


def _cohort_weekly(sessions: pd.DataFrame, reschedules: pd.DataFrame) -> dict[str, Any]:
    in_window = sessions[sessions["scheduled_at"] <= CUTOFF].copy()
    week = (CUTOFF - in_window["scheduled_at"]).dt.days // 7
    in_window = in_window[week < WEEKS].assign(week=week[week < WEEKS])
    total = in_window.groupby("week").size().reindex(range(WEEKS), fill_value=0)
    attended = (
        in_window[in_window["status"] == "attended"]
        .groupby("week").size().reindex(range(WEEKS), fill_value=0)
    )
    resc = reschedules[reschedules["requested_at"] <= CUTOFF].copy()
    resc_week = (CUTOFF - resc["requested_at"]).dt.days // 7
    resc_count = (
        resc[resc_week < WEEKS].assign(week=resc_week[resc_week < WEEKS])
        .groupby("week").size().reindex(range(WEEKS), fill_value=0)
    )

    order = list(range(WEEKS))[::-1]
    labels = [f"{(CUTOFF - pd.Timedelta(days=7 * (w + 1) - 6)).strftime('%b %d')}" for w in order]
    return {
        "labels": labels,
        "attendance": [round(float(attended[w] / total[w] * 100), 1) if total[w] else 0.0 for w in order],
        "reschedules": [int(resc_count[w]) for w in order],
    }


def init_db(db_path: Path = DEFAULT_DB_PATH, *, seed_if_empty: bool = True) -> None:
    """Create tables and seed from data_science CSVs + model on first run."""
    with get_connection(db_path) as conn:
        conn.executescript(SCHEMA_SQL)
        count = conn.execute("SELECT COUNT(*) FROM customers").fetchone()[0]
        if seed_if_empty and count == 0:
            seed_database(conn)


def seed_database(conn: sqlite3.Connection) -> int:
    """Populate SQLite with the 3,000 modeling_df customers scored by the active ML model."""
    modeling = pd.read_csv(DATA_SCIENCE_DIR / "data_ready" / "modeling_df.csv")
    sessions = pd.read_csv(DATA_SCIENCE_DIR / "data_dummy" / "sessions.csv", parse_dates=["scheduled_at"])
    reschedules = pd.read_csv(DATA_SCIENCE_DIR / "data_dummy" / "reschedules.csv", parse_dates=["requested_at"])
    customers_raw = pd.read_csv(DATA_SCIENCE_DIR / "data_dummy" / "customers.csv")
    artifact = load_model_artifact()

    target_series = modeling["needs_follow_up"].to_numpy() if "needs_follow_up" in modeling.columns else None
    if "needs_follow_up" in modeling.columns:
        modeling = modeling.drop(columns=["needs_follow_up"])

    merged = modeling.merge(
        customers_raw[["customer_id", "coach_id", "has_personal_training", "preferred_visits_per_week"]],
        on="customer_id",
        how="left",
    )
    weekly = _weekly_counts(sessions)
    flags = {key: predicate(merged[column]).to_numpy() for key, _, column, predicate in SIGNAL_RULES}
    probabilities = artifact["model"].predict_proba(merged[artifact["feature_columns"]])[:, 1]

    model_metrics = dict(artifact.get("validation_metrics") or {})
    if not model_metrics and target_series is not None:
        preds = (probabilities >= ACTIVE_BELOW).astype(int)
        model_metrics = {
            "PR-AUC": round(float(average_precision_score(target_series, probabilities)), 3),
            "ROC-AUC": round(float(roc_auc_score(target_series, probabilities)), 3),
            "Recall": round(float(recall_score(target_series, preds)), 3),
            "Precision": round(float(precision_score(target_series, preds)), 3),
            "F1": round(float(f1_score(target_series, preds)), 3),
        }

    now = _utc_now()
    rows_to_insert: list[tuple[Any, ...]] = []
    for pos, row in enumerate(merged.itertuples(index=False)):
        cid = str(row.customer_id)
        series = weekly.loc[cid] if cid in weekly.index else None
        probability = round(float(probabilities[pos]), 3)
        signals = [
            {"key": key, "label": label, "value": round(float(getattr(row, column)), 3)}
            for key, label, column, _ in SIGNAL_RULES
            if flags[key][pos]
        ]
        weekly_obj = {
            "attended": [int(v) for v in series["attended"]] if series is not None else [0] * WEEKS,
            "scheduled": [int(v) for v in series["scheduled"]] if series is not None else [0] * WEEKS,
        }
        rows_to_insert.append((
            cid,
            str(row.package_type),
            str(row.coach_id),
            1 if bool(row.has_personal_training) else 0,
            int(row.preferred_visits_per_week),
            round(float(row.attendance_rate), 3),
            round(float(row.recent_attendance_rate), 3),
            round(float(row.attendance_trend), 3),
            int(row.attended_sessions),
            int(row.missed_sessions),
            round(float(row.visit_frequency), 3),
            int(row.max_consecutive_absences),
            int(row.days_since_last_visit),
            round(float(row.package_usage_ratio), 3),
            int(row.days_to_package_expiry),
            int(row.renewal_count),
            int(row.reschedule_count),
            round(float(row.reschedule_rate), 3),
            int(row.admin_contact_count),
            int(row.inbound_contact_count),
            int(row.outbound_contact_count),
            int(row.no_response_count),
            int(row.follow_up_count),
            int(row.resolved_count),
            probability,
            len(signals),
            risk_tier(probability),
            json.dumps(signals, separators=(",", ":")),
            json.dumps(weekly_obj, separators=(",", ":")),
            "seed",
            now,
            now,
        ))

    conn.executemany(
        """
        INSERT INTO customers (
          id, package_type, coach_id, personal_training, preferred_visits_per_week,
          attendance_rate, recent_attendance_rate, attendance_trend, attended_sessions, missed_sessions,
          visit_frequency, max_consecutive_absences, days_since_last_visit, package_usage_ratio,
          days_to_package_expiry, renewal_count, reschedule_count, reschedule_rate,
          admin_contact_count, inbound_contact_count, outbound_contact_count, no_response_count,
          follow_up_count, resolved_count, probability, rule_score, risk, signals_json, weekly_json,
          source, created_at, updated_at
        ) VALUES (
          ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        )
        """,
        rows_to_insert,
    )

    model_name = str(artifact.get("model_name", "Logistic Regression (risk_model.joblib)"))
    meta_entries = {
        "cutoff": CUTOFF.strftime("%Y-%m-%d"),
        "horizon": HORIZON,
        "scoring": f"{model_name} probability (live API)",
        "modelName": model_name,
        "modelMetrics": json.dumps(model_metrics, separators=(",", ":")),
        "thresholds": json.dumps({"activeBelow": ACTIVE_BELOW, "atRiskAbove": AT_RISK_ABOVE}, separators=(",", ":")),
        "weekly": json.dumps(_cohort_weekly(sessions, reschedules), separators=(",", ":")),
        "seededAt": now,
    }
    conn.executemany(
        "INSERT OR REPLACE INTO dataset_meta (key, value) VALUES (?, ?)",
        list(meta_entries.items()),
    )
    conn.commit()
    return len(rows_to_insert)


def row_to_customer(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "packageType": row["package_type"],
        "coachId": row["coach_id"],
        "personalTraining": bool(row["personal_training"]),
        "preferredVisitsPerWeek": int(row["preferred_visits_per_week"]),
        "attendanceRate": float(row["attendance_rate"]),
        "recentAttendanceRate": float(row["recent_attendance_rate"]),
        "attendanceTrend": float(row["attendance_trend"]),
        "attendedSessions": int(row["attended_sessions"]),
        "missedSessions": int(row["missed_sessions"]),
        "visitFrequency": float(row["visit_frequency"]),
        "maxConsecutiveAbsences": int(row["max_consecutive_absences"]),
        "daysSinceLastVisit": int(row["days_since_last_visit"]),
        "packageUsageRatio": float(row["package_usage_ratio"]),
        "daysToPackageExpiry": int(row["days_to_package_expiry"]),
        "renewalCount": int(row["renewal_count"]),
        "rescheduleCount": int(row["reschedule_count"]),
        "rescheduleRate": float(row["reschedule_rate"]),
        "adminContactCount": int(row["admin_contact_count"]),
        "inboundContactCount": int(row["inbound_contact_count"]),
        "outboundContactCount": int(row["outbound_contact_count"]),
        "noResponseCount": int(row["no_response_count"]),
        "followUpCount": int(row["follow_up_count"]),
        "resolvedCount": int(row["resolved_count"]),
        "probability": float(row["probability"]),
        "ruleScore": int(row["rule_score"]),
        "risk": row["risk"],
        "signals": json.loads(row["signals_json"]),
        "weekly": json.loads(row["weekly_json"]),
        "source": row["source"],
    }


def _compute_cohort_attendance(customers: list[dict[str, Any]], fallback_attendance: list[float]) -> list[float]:
    if not customers:
        return [0.0] * WEEKS
    series: list[float] = []
    for week in range(WEEKS):
        attended = sum(int(c["weekly"]["attended"][week]) for c in customers)
        scheduled = sum(int(c["weekly"]["scheduled"][week]) for c in customers)
        if scheduled > 0:
            series.append(round(attended / scheduled * 100.0, 1))
        else:
            series.append(fallback_attendance[week] if week < len(fallback_attendance) else 0.0)
    return series


def fetch_dataset_payload(db_path: Path = DEFAULT_DB_PATH) -> dict[str, Any]:
    with get_connection(db_path) as conn:
        meta_rows = {r["key"]: r["value"] for r in conn.execute("SELECT key, value FROM dataset_meta")}
        customer_rows = conn.execute(
            "SELECT * FROM customers ORDER BY probability DESC, id ASC"
        ).fetchall()
        followup_rows = conn.execute("SELECT customer_id, draft, reviewed FROM follow_ups").fetchall()

    customers = [row_to_customer(row) for row in customer_rows]
    coaches = sorted({c["coachId"] for c in customers if c["coachId"]})

    drafts: dict[str, str] = {}
    reviewed: dict[str, bool] = {}
    for item in followup_rows:
        if item["draft"]:
            drafts[item["customer_id"]] = item["draft"]
        if item["reviewed"]:
            reviewed[item["customer_id"]] = True

    stored_weekly = json.loads(meta_rows.get("weekly", '{"labels":["W1","W2","W3","W4","W5","W6"],"attendance":[0,0,0,0,0,0],"reschedules":[0,0,0,0,0,0]}'))
    weekly = {
        "labels": stored_weekly["labels"],
        "attendance": _compute_cohort_attendance(customers, stored_weekly.get("attendance", [])),
        "reschedules": stored_weekly["reschedules"],
    }

    artifact = load_model_artifact()
    meta = {
        "cutoff": meta_rows.get("cutoff", CUTOFF.strftime("%Y-%m-%d")),
        "horizon": meta_rows.get("horizon", HORIZON),
        "totalCustomers": len(customers),
        "scoring": meta_rows.get("scoring", "Random Forest model probability (live API)"),
        "modelName": meta_rows.get("modelName", str(artifact.get("model_name", "Random Forest"))),
        "modelMetrics": json.loads(meta_rows.get("modelMetrics", "{}")),
        "thresholds": json.loads(
            meta_rows.get("thresholds", json.dumps({"activeBelow": ACTIVE_BELOW, "atRiskAbove": AT_RISK_ABOVE}))
        ),
        "weekly": weekly,
    }
    return {
        "meta": meta,
        "customers": customers,
        "drafts": drafts,
        "reviewed": reviewed,
        "coaches": coaches,
    }


def next_customer_id(db_path: Path = DEFAULT_DB_PATH) -> str:
    with get_connection(db_path) as conn:
        ids = [row["id"] for row in conn.execute("SELECT id FROM customers")]
    max_num = 0
    for cid in ids:
        match = ID_PATTERN.match(cid)
        if match:
            max_num = max(max_num, int(match.group(1)))
    return f"CUST-{max_num + 1:05d}"


def list_coaches(db_path: Path = DEFAULT_DB_PATH) -> list[str]:
    with get_connection(db_path) as conn:
        rows = conn.execute("SELECT DISTINCT coach_id FROM customers ORDER BY coach_id ASC").fetchall()
    return [row["coach_id"] for row in rows if row["coach_id"]]


def get_customer(customer_id: str, db_path: Path = DEFAULT_DB_PATH) -> dict[str, Any] | None:
    with get_connection(db_path) as conn:
        row = conn.execute("SELECT * FROM customers WHERE id = ?", (customer_id,)).fetchone()
    return row_to_customer(row) if row is not None else None


def insert_customer(scored: dict[str, Any], *, source: str = "manual", db_path: Path = DEFAULT_DB_PATH) -> dict[str, Any]:
    now = _utc_now()
    with get_connection(db_path) as conn:
        conn.execute(
            """
            INSERT INTO customers (
              id, package_type, coach_id, personal_training, preferred_visits_per_week,
              attendance_rate, recent_attendance_rate, attendance_trend, attended_sessions, missed_sessions,
              visit_frequency, max_consecutive_absences, days_since_last_visit, package_usage_ratio,
              days_to_package_expiry, renewal_count, reschedule_count, reschedule_rate,
              admin_contact_count, inbound_contact_count, outbound_contact_count, no_response_count,
              follow_up_count, resolved_count, probability, rule_score, risk, signals_json, weekly_json,
              source, created_at, updated_at
            ) VALUES (
              ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
            )
            """,
            (
                scored["id"],
                scored["packageType"],
                scored["coachId"],
                1 if scored["personalTraining"] else 0,
                scored["preferredVisitsPerWeek"],
                scored["attendanceRate"],
                scored["recentAttendanceRate"],
                scored["attendanceTrend"],
                scored["attendedSessions"],
                scored["missedSessions"],
                scored["visitFrequency"],
                scored["maxConsecutiveAbsences"],
                scored["daysSinceLastVisit"],
                scored["packageUsageRatio"],
                scored["daysToPackageExpiry"],
                scored["renewalCount"],
                scored["rescheduleCount"],
                scored["rescheduleRate"],
                scored["adminContactCount"],
                scored["inboundContactCount"],
                scored["outboundContactCount"],
                scored["noResponseCount"],
                scored["followUpCount"],
                scored["resolvedCount"],
                scored["probability"],
                scored["ruleScore"],
                scored["risk"],
                json.dumps(scored["signals"], separators=(",", ":")),
                json.dumps(scored["weekly"], separators=(",", ":")),
                source,
                now,
                now,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM customers WHERE id = ?", (scored["id"],)).fetchone()
    return row_to_customer(row)


def update_customer_record(customer_id: str, scored: dict[str, Any], db_path: Path = DEFAULT_DB_PATH) -> dict[str, Any] | None:
    now = _utc_now()
    with get_connection(db_path) as conn:
        cursor = conn.execute(
            """
            UPDATE customers SET
              package_type = ?, coach_id = ?, personal_training = ?, preferred_visits_per_week = ?,
              attendance_rate = ?, recent_attendance_rate = ?, attendance_trend = ?,
              attended_sessions = ?, missed_sessions = ?, visit_frequency = ?,
              max_consecutive_absences = ?, days_since_last_visit = ?, package_usage_ratio = ?,
              days_to_package_expiry = ?, renewal_count = ?, reschedule_count = ?, reschedule_rate = ?,
              admin_contact_count = ?, inbound_contact_count = ?, outbound_contact_count = ?,
              no_response_count = ?, follow_up_count = ?, resolved_count = ?,
              probability = ?, rule_score = ?, risk = ?, signals_json = ?, weekly_json = ?,
              updated_at = ?
            WHERE id = ?
            """,
            (
                scored["packageType"],
                scored["coachId"],
                1 if scored["personalTraining"] else 0,
                scored["preferredVisitsPerWeek"],
                scored["attendanceRate"],
                scored["recentAttendanceRate"],
                scored["attendanceTrend"],
                scored["attendedSessions"],
                scored["missedSessions"],
                scored["visitFrequency"],
                scored["maxConsecutiveAbsences"],
                scored["daysSinceLastVisit"],
                scored["packageUsageRatio"],
                scored["daysToPackageExpiry"],
                scored["renewalCount"],
                scored["rescheduleCount"],
                scored["rescheduleRate"],
                scored["adminContactCount"],
                scored["inboundContactCount"],
                scored["outboundContactCount"],
                scored["noResponseCount"],
                scored["followUpCount"],
                scored["resolvedCount"],
                scored["probability"],
                scored["ruleScore"],
                scored["risk"],
                json.dumps(scored["signals"], separators=(",", ":")),
                json.dumps(scored["weekly"], separators=(",", ":")),
                now,
                customer_id,
            ),
        )
        conn.commit()
        if cursor.rowcount == 0:
            return None
        row = conn.execute("SELECT * FROM customers WHERE id = ?", (customer_id,)).fetchone()
    return row_to_customer(row)


def delete_customer_record(customer_id: str, db_path: Path = DEFAULT_DB_PATH) -> bool:
    with get_connection(db_path) as conn:
        cursor = conn.execute("DELETE FROM customers WHERE id = ?", (customer_id,))
        conn.commit()
        return cursor.rowcount > 0


def upsert_follow_up(
    customer_id: str,
    *,
    draft: str | None = None,
    reviewed: bool | None = None,
    db_path: Path = DEFAULT_DB_PATH,
) -> dict[str, Any] | None:
    now = _utc_now()
    with get_connection(db_path) as conn:
        exists = conn.execute("SELECT 1 FROM customers WHERE id = ?", (customer_id,)).fetchone()
        if exists is None:
            return None
        current = conn.execute(
            "SELECT draft, reviewed FROM follow_ups WHERE customer_id = ?", (customer_id,)
        ).fetchone()
        next_draft = current["draft"] if (draft is None and current is not None) else (draft or "")
        next_reviewed = (
            bool(current["reviewed"])
            if (reviewed is None and current is not None)
            else bool(reviewed)
        )
        if not next_draft and not next_reviewed:
            conn.execute("DELETE FROM follow_ups WHERE customer_id = ?", (customer_id,))
        else:
            conn.execute(
                """
                INSERT INTO follow_ups (customer_id, draft, reviewed, updated_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(customer_id) DO UPDATE SET
                  draft = excluded.draft,
                  reviewed = excluded.reviewed,
                  updated_at = excluded.updated_at
                """,
                (customer_id, next_draft, 1 if next_reviewed else 0, now),
            )
        conn.commit()
    return {"customerId": customer_id, "draft": next_draft, "reviewed": next_reviewed}

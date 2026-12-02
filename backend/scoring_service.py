"""Validation, auto-derived feature calculation, and real-time ML risk scoring."""

from __future__ import annotations

import math
import os
import sys
import warnings
from functools import lru_cache
from pathlib import Path
from typing import Any

import joblib
import pandas as pd
import sklearn.compose._column_transformer as _ct

REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_SCIENCE_DIR = (
    REPO_ROOT
    if (REPO_ROOT / "scoring.py").exists()
    else REPO_ROOT / "data_science"
)
if str(DATA_SCIENCE_DIR) not in sys.path:
    sys.path.insert(0, str(DATA_SCIENCE_DIR))

from scoring import SIGNAL_RULES  # noqa: E402


def _resolve_model_path() -> Path:
    env_path = os.environ.get("GYMNASYUM_MODEL_PATH")
    if env_path:
        return Path(env_path)
    for candidate in (
        REPO_ROOT / "risk_model.joblib",
        DATA_SCIENCE_DIR / "risk_model.joblib",
    ):
        if candidate.exists():
            return candidate
    return REPO_ROOT / "risk_model.joblib"


MODEL_PATH = _resolve_model_path()
CUTOFF = pd.Timestamp("2025-03-31")
HORIZON = "2025-04-01..2025-04-27"
WEEKS = 6
OBSERVATION_WEEKS = 85.0 / 7.0  # Jan 6, 2025 -> Mar 31, 2025 (matches modeling_df.csv)
ACTIVE_BELOW = 0.50
AT_RISK_ABOVE = 0.75
VALID_PACKAGES = ("Monthly", "Quarterly", "Annual")


class ValidationError(ValueError):
    """Raised when customer input fails schema or domain validation."""

    def __init__(self, message: str, field: str | None = None):
        super().__init__(message)
        self.message = message
        self.field = field


def _ensure_sklearn_unpickle_compat() -> None:
    """Restore _RemainderColsList removed in scikit-learn >= 1.7 when loading 1.6.x pickles."""
    if not hasattr(_ct, "_RemainderColsList"):
        class _RemainderColsList(list):
            pass

        _ct._RemainderColsList = _RemainderColsList


def _friendly_estimator_name(estimator: Any) -> str:
    final_step = estimator.steps[-1][1] if hasattr(estimator, "steps") and estimator.steps else estimator
    raw_name = type(final_step).__name__
    labels = {
        "LogisticRegression": "Logistic Regression",
        "RandomForestClassifier": "Random Forest",
        "GradientBoostingClassifier": "Gradient Boosting",
    }
    return labels.get(raw_name, raw_name)


@lru_cache(maxsize=1)
def load_model_artifact() -> dict[str, Any]:
    """Load the serialized model pipeline once per process (supports raw Pipeline or dict bundle)."""
    _ensure_sklearn_unpickle_compat()
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        loaded = joblib.load(MODEL_PATH)

    if isinstance(loaded, dict) and "model" in loaded:
        return loaded

    feature_columns = list(getattr(loaded, "feature_names_in_", []))
    if not feature_columns:
        raise RuntimeError(f"Model at {MODEL_PATH} does not expose feature_names_in_.")

    return {
        "model": loaded,
        "model_name": f"{_friendly_estimator_name(loaded)} ({MODEL_PATH.name})",
        "feature_columns": feature_columns,
        "validation_metrics": {},
    }


def risk_tier(probability: float) -> str:
    if probability >= AT_RISK_ABOVE:
        return "At risk"
    if probability >= ACTIVE_BELOW:
        return "Need attention"
    return "Active"


def _clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def _as_int(payload: dict[str, Any], key: str, default: int, *, min_value: int = 0, max_value: int | None = None) -> int:
    raw = payload.get(key)
    if raw is None or raw == "":
        value = default
    else:
        try:
            parsed = float(raw)
        except (TypeError, ValueError) as exc:
            raise ValidationError(f"{key} must be a valid integer.", field=key) from exc
        if not math.isfinite(parsed) or not float(parsed).is_integer():
            raise ValidationError(f"{key} must be a whole number.", field=key)
        value = int(parsed)
    if value < min_value:
        raise ValidationError(f"{key} must be at least {min_value}.", field=key)
    if max_value is not None and value > max_value:
        raise ValidationError(f"{key} must be at most {max_value}.", field=key)
    return value


def _as_float(payload: dict[str, Any], key: str, default: float | None, *, min_value: float, max_value: float) -> float | None:
    raw = payload.get(key)
    if raw is None or raw == "":
        return default
    try:
        value = float(raw)
    except (TypeError, ValueError) as exc:
        raise ValidationError(f"{key} must be a valid number.", field=key) from exc
    if not math.isfinite(value):
        raise ValidationError(f"{key} must be a finite number.", field=key)
    if value < min_value or value > max_value:
        raise ValidationError(f"{key} must be between {min_value} and {max_value}.", field=key)
    return value


def synthesize_weekly(
    preferred_visits_per_week: int,
    attendance_rate: float,
    recent_attendance_rate: float,
) -> dict[str, list[int]]:
    """Build a 6-week (oldest -> newest) scheduled/attended series consistent with rates."""
    scheduled = [max(1, int(preferred_visits_per_week))] * WEEKS
    attended: list[int] = []
    for week_index in range(WEEKS):
        # First 2 weeks reflect overall historical rate; last 4 weeks (~30d) reflect recent rate.
        rate = attendance_rate if week_index < 2 else recent_attendance_rate
        count = int(round(scheduled[week_index] * _clamp(rate, 0.0, 1.0)))
        attended.append(max(0, min(scheduled[week_index], count)))
    return {"attended": attended, "scheduled": scheduled}


def normalize_customer_payload(payload: dict[str, Any], *, require_id: bool = False) -> dict[str, Any]:
    """Validate incoming JSON payload and compute auto-derived model features."""
    if not isinstance(payload, dict):
        raise ValidationError("Request body must be a JSON object.")

    customer_id = str(payload.get("id") or "").strip()
    if require_id and not customer_id:
        raise ValidationError("Customer ID is required.", field="id")
    if customer_id and len(customer_id) > 40:
        raise ValidationError("Customer ID must be 40 characters or fewer.", field="id")

    package_type = str(payload.get("packageType") or "Monthly").strip()
    if package_type not in VALID_PACKAGES:
        raise ValidationError(
            f"packageType must be one of {', '.join(VALID_PACKAGES)}.",
            field="packageType",
        )

    coach_id = str(payload.get("coachId") or "COACH-001").strip()
    if not coach_id or len(coach_id) > 40:
        raise ValidationError("coachId is required and must be 40 characters or fewer.", field="coachId")

    personal_training = bool(payload.get("personalTraining", False))
    preferred_visits = _as_int(payload, "preferredVisitsPerWeek", 2, min_value=1, max_value=7)

    attended_sessions = _as_int(payload, "attendedSessions", 0, min_value=0, max_value=500)
    missed_sessions = _as_int(payload, "missedSessions", 0, min_value=0, max_value=500)
    total_sessions = attended_sessions + missed_sessions

    recent_attendance_rate = _as_float(
        payload, "recentAttendanceRate", 0.65, min_value=0.0, max_value=1.0
    )
    assert recent_attendance_rate is not None

    max_consecutive_absences = _as_int(payload, "maxConsecutiveAbsences", 0, min_value=0, max_value=100)
    days_since_last_visit = _as_int(payload, "daysSinceLastVisit", 0, min_value=0, max_value=365)

    package_usage_ratio = _as_float(
        payload, "packageUsageRatio", 0.5, min_value=0.0, max_value=1.0
    )
    assert package_usage_ratio is not None

    days_to_package_expiry = _as_int(payload, "daysToPackageExpiry", 14, min_value=0, max_value=365)
    renewal_count = _as_int(payload, "renewalCount", 0, min_value=0, max_value=50)
    reschedule_count = _as_int(payload, "rescheduleCount", 0, min_value=0, max_value=200)

    admin_contact_count = _as_int(payload, "adminContactCount", 0, min_value=0, max_value=100)
    no_response_count = _as_int(payload, "noResponseCount", 0, min_value=0, max_value=100)
    if no_response_count > admin_contact_count:
        raise ValidationError(
            "noResponseCount cannot exceed adminContactCount.",
            field="noResponseCount",
        )

    # Auto-derived features (can be explicitly overridden in Advanced section)
    default_attendance_rate = (attended_sessions / total_sessions) if total_sessions > 0 else 0.0
    attendance_rate = _as_float(
        payload, "attendanceRate", default_attendance_rate, min_value=0.0, max_value=1.0
    )
    assert attendance_rate is not None

    default_visit_freq = attended_sessions / OBSERVATION_WEEKS
    visit_frequency = _as_float(
        payload, "visitFrequency", default_visit_freq, min_value=0.0, max_value=21.0
    )
    assert visit_frequency is not None

    default_trend = _clamp(recent_attendance_rate - attendance_rate, -1.0, 1.0)
    attendance_trend = _as_float(
        payload, "attendanceTrend", default_trend, min_value=-1.0, max_value=1.0
    )
    assert attendance_trend is not None

    default_reschedule_rate = min(reschedule_count / total_sessions, 1.0) if total_sessions > 0 else 0.0
    reschedule_rate = _as_float(
        payload, "rescheduleRate", default_reschedule_rate, min_value=0.0, max_value=1.0
    )
    assert reschedule_rate is not None

    # Contact breakdown features required by the 20-feature Random Forest model
    default_outbound = min(
        admin_contact_count,
        max(no_response_count, int(round(admin_contact_count * 0.5))),
    )
    default_inbound = max(admin_contact_count - default_outbound, 0)

    has_inbound = payload.get("inboundContactCount") not in (None, "")
    has_outbound = payload.get("outboundContactCount") not in (None, "")
    if has_inbound and has_outbound:
        inbound_contact_count = _as_int(payload, "inboundContactCount", default_inbound, min_value=0, max_value=100)
        outbound_contact_count = _as_int(payload, "outboundContactCount", default_outbound, min_value=0, max_value=100)
    elif has_outbound:
        outbound_contact_count = _as_int(payload, "outboundContactCount", default_outbound, min_value=0, max_value=admin_contact_count)
        inbound_contact_count = max(admin_contact_count - outbound_contact_count, 0)
    elif has_inbound:
        inbound_contact_count = _as_int(payload, "inboundContactCount", default_inbound, min_value=0, max_value=admin_contact_count)
        outbound_contact_count = max(admin_contact_count - inbound_contact_count, 0)
    else:
        inbound_contact_count = default_inbound
        outbound_contact_count = default_outbound

    remaining_outcomes = max(admin_contact_count - no_response_count, 0)
    follow_up_count = _as_int(payload, "followUpCount", 0, min_value=0, max_value=admin_contact_count)
    default_resolved = max(remaining_outcomes - follow_up_count, 0)
    resolved_count = _as_int(payload, "resolvedCount", default_resolved, min_value=0, max_value=admin_contact_count)

    if no_response_count + follow_up_count + resolved_count > admin_contact_count:
        raise ValidationError(
            "Sum of noResponseCount, followUpCount, and resolvedCount cannot exceed adminContactCount.",
            field="followUpCount",
        )

    raw_weekly = payload.get("weekly")
    if (
        isinstance(raw_weekly, dict)
        and isinstance(raw_weekly.get("attended"), list)
        and isinstance(raw_weekly.get("scheduled"), list)
        and len(raw_weekly["attended"]) == WEEKS
        and len(raw_weekly["scheduled"]) == WEEKS
    ):
        weekly = {
            "attended": [max(0, int(v)) for v in raw_weekly["attended"]],
            "scheduled": [max(0, int(v)) for v in raw_weekly["scheduled"]],
        }
    else:
        weekly = synthesize_weekly(preferred_visits, attendance_rate, recent_attendance_rate)

    return {
        "id": customer_id,
        "packageType": package_type,
        "coachId": coach_id,
        "personalTraining": personal_training,
        "preferredVisitsPerWeek": preferred_visits,
        "attendanceRate": round(attendance_rate, 3),
        "recentAttendanceRate": round(recent_attendance_rate, 3),
        "attendanceTrend": round(attendance_trend, 3),
        "attendedSessions": attended_sessions,
        "missedSessions": missed_sessions,
        "visitFrequency": round(visit_frequency, 3),
        "maxConsecutiveAbsences": max_consecutive_absences,
        "daysSinceLastVisit": days_since_last_visit,
        "packageUsageRatio": round(package_usage_ratio, 3),
        "daysToPackageExpiry": days_to_package_expiry,
        "renewalCount": renewal_count,
        "rescheduleCount": reschedule_count,
        "rescheduleRate": round(reschedule_rate, 3),
        "adminContactCount": admin_contact_count,
        "inboundContactCount": inbound_contact_count,
        "outboundContactCount": outbound_contact_count,
        "noResponseCount": no_response_count,
        "followUpCount": follow_up_count,
        "resolvedCount": resolved_count,
        "weekly": weekly,
    }


def _to_model_row(record: dict[str, Any]) -> dict[str, Any]:
    return {
        "attendance_rate": record["attendanceRate"],
        "recent_attendance_rate": record["recentAttendanceRate"],
        "attended_sessions": record["attendedSessions"],
        "missed_sessions": record["missedSessions"],
        "visit_frequency": record["visitFrequency"],
        "attendance_trend": record["attendanceTrend"],
        "max_consecutive_absences": record["maxConsecutiveAbsences"],
        "days_since_last_visit": record["daysSinceLastVisit"],
        "package_usage_ratio": record["packageUsageRatio"],
        "days_to_package_expiry": record["daysToPackageExpiry"],
        "renewal_count": record["renewalCount"],
        "reschedule_count": record["rescheduleCount"],
        "reschedule_rate": record["rescheduleRate"],
        "admin_contact_count": record["adminContactCount"],
        "inbound_contact_count": record["inboundContactCount"],
        "outbound_contact_count": record["outboundContactCount"],
        "no_response_count": record["noResponseCount"],
        "follow_up_count": record["followUpCount"],
        "resolved_count": record["resolvedCount"],
        "package_type": record["packageType"],
    }


def score_customer(record: dict[str, Any]) -> dict[str, Any]:
    """Run the trained Random Forest model and 8 priority signal rules on one customer."""
    artifact = load_model_artifact()
    model_row = _to_model_row(record)
    frame = pd.DataFrame([model_row])[artifact["feature_columns"]]

    probability = round(float(artifact["model"].predict_proba(frame)[0, 1]), 3)
    signals = []
    for key, label, column, predicate in SIGNAL_RULES:
        if bool(predicate(frame[column]).iloc[0]):
            signals.append({
                "key": key,
                "label": label,
                "value": round(float(model_row[column]), 3),
            })

    return {
        **record,
        "probability": probability,
        "ruleScore": len(signals),
        "risk": risk_tier(probability),
        "signals": signals,
    }

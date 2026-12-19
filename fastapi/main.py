"""FastAPI service for ML risk prediction and real-time per-customer follow-up draft generation."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

import joblib
import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")
API_KEY = os.environ.get("GEMINI_API_KEY", "").strip()

BASE_DIR = Path(__file__).resolve().parent
DEFAULT_MODEL_DIR = BASE_DIR.parent / "modeling"
MODEL_DIR = Path(os.environ.get("MODEL_DIR", str(DEFAULT_MODEL_DIR)))

RISK_MODEL = None
FEATURE_COLUMNS: list[str] = []
TIER_CONFIG: dict[str, Any] = {"t_attention": 0.5, "t_risk": 0.7}

if (MODEL_DIR / "risk_model.joblib").exists():
    RISK_MODEL = joblib.load(MODEL_DIR / "risk_model.joblib")
if (MODEL_DIR / "feature_columns.json").exists():
    FEATURE_COLUMNS = json.loads((MODEL_DIR / "feature_columns.json").read_text(encoding="utf-8")).get("features", [])
if (MODEL_DIR / "tier_config.json").exists():
    TIER_CONFIG = json.loads((MODEL_DIR / "tier_config.json").read_text(encoding="utf-8"))

CAMEL_TO_SNAKE = {
    "attendanceRate": "attendance_rate",
    "recentAttendanceRate": "recent_attendance_rate",
    "attendedSessions": "attended_sessions",
    "missedSessions": "missed_sessions",
    "visitFrequency": "visit_frequency",
    "attendanceTrend": "attendance_trend",
    "maxConsecutiveAbsences": "max_consecutive_absences",
    "daysSinceLastVisit": "days_since_last_visit",
    "packageUsageRatio": "package_usage_ratio",
    "daysToPackageExpiry": "days_to_package_expiry",
    "renewalCount": "renewal_count",
    "rescheduleCount": "reschedule_count",
    "rescheduleRate": "reschedule_rate",
    "adminContactCount": "admin_contact_count",
    "inboundContactCount": "inbound_contact_count",
    "outboundContactCount": "outbound_contact_count",
    "noResponseCount": "no_response_count",
    "followUpCount": "follow_up_count",
    "resolvedCount": "resolved_count",
    "packageType": "package_type",
}

TEMPLATE = {
    "Need attention": (
        "Halo Kak {nama}, kami dari Gymnasyum. Kami melihat jadwal latihan Kakak belakangan ini "
        "agak berkurang. Apakah ada kendala yang bisa kami bantu, misalnya penyesuaian jadwal sesi? "
        "Kabari kami ya, supaya latihan Kakak tetap nyaman dan berjalan sesuai target."
    ),
    "At risk": (
        "Halo Kak {nama}, kami dari Gymnasyum. Kami melihat kehadiran Kakak belakangan ini cukup berkurang "
        "dan ingin memastikan semuanya baik-baik saja. Jika ada kendala jadwal atau hal lain, "
        "kami siap membantu mengatur ulang sesi atau membahas program yang lebih cocok. "
        "Boleh kami bantu hari ini?"
    ),
}

app = FastAPI(title="Gymnasyum Follow-up AI Service", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("CORS_ORIGIN", "*").split(","),
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
)


class SignalItem(BaseModel):
    key: str | None = None
    label: str
    value: float | int | None = None


class GenerateRequest(BaseModel):
    tier: str = Field(..., description="Risk tier: Active, Need attention, or At risk")
    signals: list[SignalItem] = Field(default_factory=list)
    packageType: str | None = None
    useLlm: bool = True


class GenerateResponse(BaseModel):
    draft: str
    source: str
    model: str | None = None


class PredictRequest(BaseModel):
    attendanceRate: float
    recentAttendanceRate: float
    attendedSessions: int
    missedSessions: int
    visitFrequency: float
    attendanceTrend: float
    maxConsecutiveAbsences: int
    daysSinceLastVisit: int
    packageUsageRatio: float
    daysToPackageExpiry: int
    renewalCount: int
    rescheduleCount: int
    rescheduleRate: float
    adminContactCount: int
    inboundContactCount: int
    outboundContactCount: int
    noResponseCount: int
    followUpCount: int
    resolvedCount: int
    packageType: str


class PredictResponse(BaseModel):
    probability: float
    risk: str
    model: str


def normalize_tier(tier: str) -> str:
    lowered = tier.strip().lower()
    if lowered == "at risk":
        return "At risk"
    if lowered == "need attention":
        return "Need attention"
    return "Active"


def get_gemini_client() -> Any | None:
    if not API_KEY:
        return None
    try:
        from google import genai
        return genai.Client(api_key=API_KEY)
    except Exception:
        return None


def format_signals(signals: list[SignalItem]) -> str:
    if not signals:
        return "tidak ada faktor yang menonjol"
    parts = []
    for item in signals[:4]:
        if item.value is not None:
            parts.append(f"{item.label} (nilai {round(float(item.value), 2)})")
        else:
            parts.append(item.label)
    return "; ".join(parts)


def build_prompt(tier: str, signals: list[SignalItem], package_type: str | None) -> str:
    faktor = format_signals(signals)
    return f"""Kamu adalah admin Gymnasyum (gym dan private coaching) yang menulis pesan WhatsApp follow-up ke customer.

Tulis SATU pesan dalam bahasa Indonesia yang hangat dan sopan, maksimal 70 kata, diawali sapaan "Halo Kak {{nama}}" (biarkan {{nama}} apa adanya).

Konteks internal (jangan disebut mentah ke customer):
- Kategori customer: {tier}
- Faktor yang mendorong penilaian: {faktor}
- Jenis paket: {package_type or "tidak diketahui"}

Aturan:
- Jangan menuduh, menyalahkan, atau menyebut customer akan berhenti.
- Jangan menyebut angka probabilitas, nama kategori, atau istilah teknis.
- Jangan menjanjikan diskon, harga, atau hal lain yang tidak disebutkan di atas.
- Akhiri dengan satu ajakan ringan, misalnya menawarkan bantuan mengatur ulang jadwal.
- Balas hanya dengan isi pesan."""


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "riskModelLoaded": RISK_MODEL is not None,
        "geminiConfigured": bool(API_KEY),
        "model": GEMINI_MODEL,
    }


@app.post("/predict", response_model=PredictResponse)
def predict(payload: PredictRequest) -> PredictResponse:
    if RISK_MODEL is None:
        raise HTTPException(status_code=503, detail="risk_model.joblib not loaded.")

    data = payload.model_dump()
    row = {snake: data[camel] for camel, snake in CAMEL_TO_SNAKE.items()}
    cols = FEATURE_COLUMNS or list(row.keys())
    frame = pd.DataFrame([{col: row[col] for col in cols}])

    probability = round(float(RISK_MODEL.predict_proba(frame)[0, 1]), 3)
    t_attention = float(TIER_CONFIG.get("t_attention", 0.5))
    t_risk = float(TIER_CONFIG.get("t_risk", 0.7))

    if probability >= t_risk:
        risk = "At risk"
    elif probability >= t_attention:
        risk = "Need attention"
    else:
        risk = "Active"

    return PredictResponse(
        probability=probability,
        risk=risk,
        model="Logistic Regression (risk_model.joblib)",
    )


@app.post("/generate-follow-up", response_model=GenerateResponse)
def generate_follow_up(payload: GenerateRequest) -> GenerateResponse:
    tier = normalize_tier(payload.tier)
    if tier == "Active":
        return GenerateResponse(draft="(tidak perlu follow-up)", source="-", model=None)

    if payload.useLlm:
        client = get_gemini_client()
        if client is not None:
            try:
                resp = client.models.generate_content(
                    model=GEMINI_MODEL,
                    contents=build_prompt(tier, payload.signals, payload.packageType),
                )
                text = (resp.text or "").strip()
                if text:
                    return GenerateResponse(draft=text, source="gemini", model=GEMINI_MODEL)
            except Exception:
                pass

    return GenerateResponse(draft=TEMPLATE[tier], source="template", model=None)

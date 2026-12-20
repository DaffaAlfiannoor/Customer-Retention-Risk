"""FastAPI service for ML risk prediction and real-time per-customer follow-up draft generation."""

from __future__ import annotations

import json
import logging
import os
from pathlib import Path
from typing import Any

import joblib
import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

BASE_DIR = Path(__file__).resolve().parent
logger = logging.getLogger("uvicorn.error")


def load_env_files() -> None:
    """Load .env from fastapi/.env or project root if present."""
    candidates = [BASE_DIR / ".env", BASE_DIR.parent / ".env"]
    try:
        from dotenv import load_dotenv
        for env_path in candidates:
            if env_path.exists():
                load_dotenv(env_path, override=False)
        return
    except ImportError:
        pass
    for env_path in candidates:
        if not env_path.exists():
            continue
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            os.environ.setdefault(key.strip(), val.strip().strip('"').strip("'"))


load_env_files()

GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite")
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


class CustomerMetrics(BaseModel):
    attendanceRate: float | None = None
    recentAttendanceRate: float | None = None
    daysSinceLastVisit: int | None = None
    packageUsageRatio: float | None = None
    daysToPackageExpiry: int | None = None
    rescheduleCount: int | None = None
    noResponseCount: int | None = None


class GenerateRequest(BaseModel):
    tier: str = Field(..., description="Risk tier: Active, Need attention, or At risk")
    signals: list[SignalItem] = Field(default_factory=list)
    packageType: str | None = None
    metrics: CustomerMetrics | None = None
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


def get_gemini_api_key() -> str:
    return os.environ.get("GEMINI_API_KEY", "").strip()


def get_gemini_client() -> Any | None:
    api_key = get_gemini_api_key()
    if not api_key:
        return None
    from google import genai
    return genai.Client(api_key=api_key)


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


def format_metrics(metrics: CustomerMetrics | None) -> str:
    if metrics is None:
        return "tidak tersedia"
    lines = []
    if metrics.attendanceRate is not None:
        lines.append(f"tingkat kehadiran keseluruhan: {round(metrics.attendanceRate * 100)}%")
    if metrics.recentAttendanceRate is not None:
        lines.append(f"kehadiran 30 hari terakhir: {round(metrics.recentAttendanceRate * 100)}%")
    if metrics.daysSinceLastVisit is not None:
        lines.append(f"hari sejak kunjungan terakhir: {metrics.daysSinceLastVisit} hari")
    if metrics.packageUsageRatio is not None:
        lines.append(f"pemakaian paket: {round(metrics.packageUsageRatio * 100)}%")
    if metrics.daysToPackageExpiry is not None:
        lines.append(f"sisa masa aktif paket: {metrics.daysToPackageExpiry} hari")
    if metrics.rescheduleCount is not None:
        lines.append(f"jumlah reschedule: {metrics.rescheduleCount} kali")
    if metrics.noResponseCount is not None:
        lines.append(f"kontak tidak direspons: {metrics.noResponseCount} kali")
    return "; ".join(lines) or "tidak tersedia"


def build_prompt(
    tier: str,
    signals: list[SignalItem],
    package_type: str | None,
    metrics: CustomerMetrics | None = None,
) -> str:
    faktor = format_signals(signals)
    ringkasan_metrik = format_metrics(metrics)
    return f"""Kamu adalah admin Gymnasyum (gym dan private coaching) yang menulis pesan WhatsApp follow-up ke customer.

Analisis kondisi customer di bawah ini dan tulis SATU pesan WhatsApp dalam bahasa Indonesia yang hangat, personal, dan sopan (maksimal 75 kata), diawali sapaan "Halo Kak {{nama}}" (biarkan {{nama}} apa adanya).

Konteks internal customer (gunakan untuk menentukan pendekatan follow-up yang paling tepat, jangan disebut mentah ke customer):
- Kategori risiko: {tier}
- Sinyal utama: {faktor}
- Ringkasan aktivitas: {ringkasan_metrik}
- Jenis paket: {package_type or "tidak diketahui"}

Aturan:
- Sesuaikan isi pesan dan solusi yang ditawarkan dengan sinyal/aktivitas customer (misal: tawaran atur ulang jadwal jika sering reschedule/jarang datang, atau ingatkan pemanfaatan sisa sesi jika paket hampir habis).
- Jangan menuduh, menyalahkan, atau menyebut customer akan berhenti.
- Jangan menyebut angka probabilitas, nama kategori risiko, atau istilah teknis.
- Jangan menjanjikan diskon, harga, atau hal lain yang tidak disebutkan di atas.
- Akhiri dengan satu ajakan ringan yang relevan.
- Balas hanya dengan isi pesan."""


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "riskModelLoaded": RISK_MODEL is not None,
        "geminiConfigured": bool(get_gemini_api_key()),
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

    if not payload.useLlm:
        return GenerateResponse(draft=TEMPLATE[tier], source="template", model=None)

    if not get_gemini_api_key():
        raise HTTPException(
            status_code=503,
            detail="GEMINI_API_KEY is not configured. Set GEMINI_API_KEY in fastapi/.env or environment.",
        )

    try:
        client = get_gemini_client()
        resp = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=build_prompt(tier, payload.signals, payload.packageType, payload.metrics),
        )
        text = (resp.text or "").strip()
        if not text:
            raise RuntimeError("Gemini returned an empty response.")
        return GenerateResponse(draft=text, source="gemini", model=GEMINI_MODEL)
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Gemini API generation failed: %s", exc)
        raise HTTPException(status_code=502, detail=f"Gemini API error: {exc}") from exc

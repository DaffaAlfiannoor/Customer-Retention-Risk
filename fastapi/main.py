"""FastAPI service for real-time per-customer follow-up draft generation."""

from __future__ import annotations

import os
from typing import Any

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")
API_KEY = os.environ.get("GEMINI_API_KEY", "").strip()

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
        "geminiConfigured": bool(API_KEY),
        "model": GEMINI_MODEL,
    }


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

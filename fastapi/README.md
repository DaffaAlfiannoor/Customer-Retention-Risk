# Gymnasyum Follow-up AI Service (FastAPI)

Service Python ringan menggunakan **FastAPI** untuk menghasilkan draf pesan *follow-up* secara *real-time* per customer (1 per 1 saat tombol **Generate draft** diklik di web).

## Menjalankan

```bash
cd ai_service
pip install -r requirements.txt
set GEMINI_API_KEY=your_api_key_here   # opsional; tanpa key akan memakai template
uvicorn main:app --reload --port 8000
```

## Endpoint

- `GET /health` — cek status service & ketersediaan `GEMINI_API_KEY`.
- `POST /generate-follow-up` — menerima `{ tier, signals, packageType, useLlm }` untuk 1 customer dan mengembalikan `{ draft, source, model }`.

Backend Express (`backend/server.js`) akan memanggil service ini melalui `AI_SERVICE_URL` (default: `http://127.0.0.1:8000`).

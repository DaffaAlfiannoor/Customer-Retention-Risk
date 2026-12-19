# Gymnasyum Pulse API (Express)

Backend REST API untuk dashboard Gymnasyum Pulse. Node.js + Express + SQLite + Joi.
Model Logistic Regression dijalankan langsung di Node dari `model.json` (hasil ekspor `scripts/export_model_json.py`), jadi tidak butuh Python saat runtime.

## Menjalankan

```bash
npm install
npm start          # http://localhost:5000
npm test           # node --test
```

Butuh **Node.js 22.5+** karena memakai modul bawaan `node:sqlite`.

Environment:

| Variabel | Default | Keterangan |
|---|---|---|
| `PORT` | `5000` | Port HTTP |
| `GYMNASYUM_DB_PATH` | `backend/data/gymnasyum.db` | Lokasi SQLite |
| `CORS_ORIGIN` | `*` | Origin frontend, mis. `https://gymnasyum-pulse.netlify.app` |
| `ADMIN_USERNAME` | `admin` | Username admin yang diseed saat tabel `users` masih kosong |
| `ADMIN_PASSWORD` | (wajib) | Password admin, min 8 karakter; hanya dipakai saat seed pertama |
| `COOKIE_SECURE` | `false` | Set `true` di produksi HTTPS |
| `COOKIE_SAMESITE` | `lax` | `none` untuk frontend & API beda domain; wajib `COOKIE_SECURE=true` |

> `backend/data/gymnasyum.db` harus berisi data (3.000+ customer). Versi kosong di riwayat Git tidak cukup — commit DB yang sudah terisi.

## API

Semua endpoint tersedia di `/api/v1/...`. Alias `/api/...` dipertahankan agar frontend lama tetap berjalan selama migrasi.

| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/api/v1/health` | — | `{ status, modelName, totalCustomers, dbPath }` |
| POST | `/api/v1/auth/login` | `{ username, password }` | `200 { user }` + cookie sesi; `401` kredensial salah; `400` body invalid |
| POST | `/api/v1/auth/logout` | — | `204` |
| GET | `/api/v1/auth/me` | — | `200 { user }` |
| GET | `/api/v1/dataset` | — | `{ meta, customers, drafts, reviewed, coaches }` |
| GET | `/api/v1/customers/next-id` | — | `{ nextId, coaches }` |
| POST | `/api/v1/customers/preview-score` | field customer | `{ probability, risk, ruleScore, signals, derived }` |
| POST | `/api/v1/customers` | field customer | `201 { customer }` |
| PUT | `/api/v1/customers/:id` | field customer | `{ customer }` |
| DELETE | `/api/v1/customers/:id` | — | `{ deleted }` |
| PUT | `/api/v1/follow-ups/:id` | `{ draft?, reviewed? }` | `{ customerId, draft, reviewed }` |

Semua endpoint selain `GET /health`, `POST /auth/login`, dan `POST /auth/logout` wajib cookie sesi (`gymnasyum_session`, HttpOnly). Tanpa sesi yang valid → `401 { "error": "Authentication required." }`.

Error:

- `400 { "error": "...", "field": "..." }` — validasi gagal
- `401 { "error": "Authentication required." }` — route terlindungi tanpa sesi valid
- `401 { "error": "Invalid username or password." }` — login gagal
- `404 { "error": "Customer '...' not found." }`
- `409 { "error": "...", "field": "id" }` — ID duplikat
- `500 { "error": "Internal server error." }`

Field customer mengikuti payload frontend (`packageType`, `coachId`, `personalTraining`, `preferredVisitsPerWeek`, `attendedSessions`, `missedSessions`, `recentAttendanceRate`, `maxConsecutiveAbsences`, `daysSinceLastVisit`, `packageUsageRatio`, `daysToPackageExpiry`, `renewalCount`, `rescheduleCount`, `adminContactCount`, `noResponseCount`). Nilai turunan (`attendanceRate`, `visitFrequency`, `attendanceTrend`, `rescheduleRate`, `inboundContactCount`, `outboundContactCount`, `followUpCount`, `resolvedCount`, `weekly`) dihitung backend.

## Deploy (Render)

- Root directory: `backend`
- Build: `npm install`
- Start: `node server.js`
- Node: 22.5+
- Env: `CORS_ORIGIN=https://gymnasyum-pulse.netlify.app`, `ADMIN_PASSWORD=<min 8 karakter>`, `COOKIE_SAMESITE=none`, `COOKIE_SECURE=true`
- `CORS_ORIGIN` harus origin frontend persis (bukan `*`) karena API memakai `credentials: true` untuk cookie sesi lintas domain.

SQLite di Render free bersifat ephemeral: data baru bisa hilang saat redeploy/spin-down. Akun dan sesi login juga ikut hilang saat redeploy, lalu admin diseed ulang dari env `ADMIN_USERNAME`/`ADMIN_PASSWORD`. Untuk data yang benar-benar persisten, pindahkan ke Postgres (Neon) atau pasang disk persisten.

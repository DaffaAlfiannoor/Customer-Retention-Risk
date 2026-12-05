# Gymnasyum Pulse — Frontend

Web dashboard untuk memantau risiko customer Gymnasyum dan menyusun antrean follow-up admin.

React 19 + TypeScript + Vite. Data disajikan oleh Express API (SQLite); ada snapshot statis sebagai fallback.

---

## Menjalankan

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # tsc -b && vite build  → dist/
```

Butuh Node.js 20+.

---

## Halaman

| Halaman | URL | Isi |
|---|---|---|
| **Overview** | `?page=Overview` | 4 KPI, attention queue 5 skor tertinggi, grafik aktivitas 6 minggu, panel detail customer |
| **Customers** | `?page=Customers` | Tabel 3.000 customer, cari by ID/coach, filter tier & package, paginasi |
| **Follow-ups** | `?page=Follow-ups` | Antrean non-active, generate draft dari data customer, tandai reviewed |
| **Activity** | `?page=Activity` | Tren per tier, frekuensi sinyal, distribusi package, rata-rata metrik |

Setiap halaman punya URL sendiri lewat query `?page=`, sehingga bisa di-bookmark dan dibagikan.

**Overlay:** pencarian customer (topbar), notifikasi (lonceng), Settings (tema, ukuran halaman, info model), How it works. `Esc` menutup semuanya.

---

## Data

Sumber utama: `GET /api/v1/dataset` dari backend Express. Backend membaca SQLite `backend/data/gymnasyum.db` (3.000+ customer) dan mengembalikan customer, draft, serta status reviewed.

Fallback: `public/data/customers.json` (snapshot statis) dipakai hanya kalau API tidak bisa dihubungi.

Snapshot diperbarui dengan menjalankan pipeline dari repo data science, lalu membangun ulang frontend:

```bash
python scripts/export_frontend_data.py
npm run build
```

### Skema ringkas

```jsonc
{
  "meta": {
    "cutoff": "2025-03-31",
    "horizon": "2025-04-01..2025-04-27",
    "totalCustomers": 3000,
    "modelName": "Logistic Regression (risk_model.joblib)",
    "modelMetrics": { "PR-AUC": 0.828, "Recall": 0.806, ... },
    "thresholds": { "activeBelow": 0.5, "atRiskAbove": 0.75 },
    "weekly": { "labels": [...], "attendance": [...], "reschedules": [...] }
  },
  "customers": [{
    "id": "CUST-00001",
    "probability": 0.944,        // keluaran model
    "risk": "At risk",           // dari threshold
    "ruleScore": 6,              // sinyal aturan yang menyala (0–8)
    "signals": [{ "key": "...", "label": "...", "value": 0.5 }],
    "weekly": { "attended": [...], "scheduled": [...] },
    "attendanceRate": 0.5, "recentAttendanceRate": 0.417,
    "packageUsageRatio": 0.409, "daysToPackageExpiry": 5,
    "daysSinceLastVisit": 3, "rescheduleCount": 3,
    "adminContactCount": 1, "packageType": "Quarterly", "coachId": "COACH-001"
    // ...total 25 field
  }]
}
```

---

## Klasifikasi risiko

Skor utama berasal dari **model Logistic Regression** (20 fitur) yang tersimpan di `risk_model.joblib` dan diekspor ke `backend/model.json`. Backend menjalankan prediksi live untuk setiap customer baru.

Tier ditentukan dari probabilitas:

| Probabilitas | Tier | Jumlah |
|---|---|---|
| < 50% | Active | 877 |
| 50% – 74% | Need attention | 1.188 |
| ≥ 75% | At risk | 935 |

Selain itu, 8 aturan heuristik tetap dihitung dan ditampilkan sebagai **bukti pendukung** di panel detail:

| Aturan | Ambang |
|---|---|
| Attendance rendah | < 60% |
| Recent attendance rendah | < 60% |
| Tren menurun | < 0 |
| Absen berurutan | ≥ 3 |
| Lama tidak kunjung | ≥ 7 hari |
| Package usage rendah | < 45% |
| Reschedule tinggi | > 8% |
| Kontak admin banyak | ≥ 3 |

> Skor ini adalah **prioritas pemantauan**, bukan keputusan final tentang customer. Admin tetap meninjau sebelum menghubungi.

---

## Struktur kode

```
src/
├── main.tsx          entry — render <App/>
├── App.tsx           shell: navigasi, state global, overlay, sinkron URL
├── data.ts           tipe, loader, formatter, template draft, tema
├── components.tsx    Sidebar, Topbar, RiskBadge, LineChart, Queue, CustomerDetail, Modal
├── overlays.tsx      Notifications, Search, Settings, How it works
└── pages/
    ├── Overview.tsx
    ├── Customers.tsx
    ├── FollowUps.tsx
    └── Activity.tsx
```

**State** disimpan di `App.tsx` dan diturunkan ke halaman: customer terpilih, draft follow-up, status reviewed, ukuran halaman, tema. Tidak ada state library.

**Routing** memakai `useState` + sinkronisasi `?page=` ke URL, bukan router. Cukup untuk 4 halaman.

**Grafik** SVG inline, tanpa library chart.

---

## Desain

| Token | Nilai |
|---|---|
| Navy (permukaan gelap) | `#17243a` |
| Lime (aksen) | `#c8f169` |
| Coral (risiko) | `#f07a62` |
| Lavender | `#e6e0f4` |
| Font body | DM Sans |
| Font judul | Fraunces |

Semua warna didefinisikan sebagai pasangan token `--x-l` / `--x-d` di `src/styles.css` lalu dipetakan lewat `light-dark()`.

### Dark mode

Mengikuti preferensi sistem secara default. Override manual (System / Light / Dark) ada di **Settings**, disimpan di `localStorage`, dan diterapkan sebelum render lewat script inline di `index.html` agar tidak berkedip.

---

## Batasan

- **Data sintetis.** Tidak merepresentasikan customer Gymnasyum sebenarnya.
- **Tanpa auth.** Siapa pun yang bisa mengakses API dapat menambah, mengubah, atau menghapus customer.
- **Draft follow-up adalah template** yang diisi dari data customer — bukan keluaran Generative AI.
- **Model binary.** `probability` adalah peluang perlu follow-up, bukan peluang churn 3 kelas. Ambang 75% untuk "At risk" adalah keputusan desain, bukan angka dari notebook.
- **Snapshot fallback.** `public/data/customers.json` tidak ikut berubah saat data di database berubah; export ulang kalau ingin memperbarui fallback.

---

## Deploy

- Frontend: Netlify/Vercel, root directory `frontend`, build `npm run build`, output `dist`. Set `VITE_API_URL` ke URL backend Express.
- Backend: Render, root directory `backend`, build `npm install`, start `node server.js`, Node 22+, set `CORS_ORIGIN` ke origin frontend.

Yang di-commit: `index.html`, `package.json`, `package-lock.json`, `tsconfig.json`, `src/`, `public/data/customers.json`. Yang tidak: `node_modules/`, `dist/`, `*.tsbuildinfo` (lihat `.gitignore`).

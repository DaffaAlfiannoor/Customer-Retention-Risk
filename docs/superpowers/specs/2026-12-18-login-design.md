# Login Admin Tunggal — Design

Tanggal: 2026-12-18

## Intent

Dashboard Gymnasyum Pulse (Express + SQLite + React/Vite) saat ini terbuka tanpa autentikasi: semua endpoint di [api.routes.js](../../../backend/routes/api.routes.js) bebas diakses dan frontend memuat data tanpa sesi. Tujuan: satu akun admin bersama melindungi dashboard dan seluruh API. Tidak ada registrasi publik — akun dibuat dari environment saat server start.

## Goals

- Satu akun admin diseed dari env saat tabel `users` kosong.
- Login username + password menghasilkan sesi cookie `httpOnly`; logout mencabut sesi; `GET /auth/me` mengecek sesi.
- Semua endpoint API selain `health`, `auth/login`, `auth/logout` wajib sesi; tanpa sesi → `401 { error: "Authentication required." }`.
- Frontend menampilkan layar Login saat belum login, tombol Sign out di sidebar (desktop dan drawer mobile), dan kembali ke Login saat API mengembalikan 401 di tengah sesi.
- Snapshot statis `frontend/public/data/customers.json` dihapus dan fallback offline di `loadDataset()` dihapus, sehingga data customer tidak bisa diambil tanpa login.
- Test backend menutup perilaku auth; build frontend lulus.

## Non-goals / Anti-goals

- Registrasi, multi-user, role/hak akses per coach, lupa password, OAuth, remember-me, audit log.
- Mempertahankan mode offline atau data customer di bundle frontend tanpa API.
- Menambah frontend test runner atau dependency baru.
- Mengubah perilaku CRUD customer, scoring, atau routing yang ada.

## Constraints

- Tanpa dependency baru: `node:crypto` (scrypt, randomBytes, timingSafeEqual, sha256), `node:sqlite`, `res.cookie`/`res.clearCookie` bawaan Express; parsing header `Cookie` manual.
- Node >=22.5, test pakai `node:test` + supertest (`npm test` di `backend`).
- Alias `/api` tetap jalan; `GET /health` tetap publik untuk monitoring.
- Copy UI berbahasa Inggris, konsisten dengan UI yang ada.
- Cookie bernama `gymnasyum_session`; `httpOnly: true`, `path: "/"`, `sameSite` dari `COOKIE_SAMESITE` (default `lax`), `secure` dari `COOKIE_SECURE` (default `false`), umur 7 hari.
- Env: `ADMIN_USERNAME` (default `admin`), `ADMIN_PASSWORD` (wajib, minimal 8 karakter saat seed).
- Tidak commit/push kecuali pengguna meminta.

## Approaches considered

1. **Session cookie `httpOnly` + tabel `sessions` di SQLite — dipilih.** Sesi bisa dicabut saat logout, token tidak terbaca JavaScript, tanpa dependency baru. Konsekuensi: di produksi lintas domain (Netlify → Render) butuh `withCredentials` di axios, `CORS_ORIGIN` eksplisit dengan `credentials: true`, `COOKIE_SAMESITE=none` + `COOKIE_SECURE=true`.
2. **JWT Bearer di localStorage.** Tidak perlu parsing cookie, tetapi rawan XSS dan tidak bisa dicabut; butuh dependency atau implementasi JWT manual.
3. **HTTP Basic auth.** Tidak ada logout, tidak ada endpoint sesi, UX buruk dan kredensial di-cache browser.

## Decisions

- **Password:** `crypto.scryptSync(password, salt, 64)` dengan salt acak 16 byte; disimpan sebagai `scrypt$<saltHex>$<hashHex>`; verifikasi pakai `timingSafeEqual`.
- **Token sesi:** 32 byte acak hex dikirim ke cookie; DB menyimpan SHA-256 hex-nya (`token_hash` sebagai primary key). TTL 7 hari (`SESSION_TTL_MS`). Sesi kedaluwarsa ditolak saat verifikasi dan dibersihkan saat login berikutnya.
- **Seed admin:** `seedAdmin(db, username, password)` dipanggil `createApp` setelah `initDatabase`. Jika tabel `users` sudah terisi, env diabaikan (password tidak direset otomatis). Jika kosong dan `ADMIN_PASSWORD` kosong atau < 8 karakter → `throw Error` yang menyebut `ADMIN_PASSWORD`; `createApp` menutup DB lalu melempar ulang.
- **Login gagal** selalu `401 { error: "Invalid username or password." }` — tidak membedakan username tidak ada vs password salah — ditambah jeda tetap 250 ms. `shortcut: jeda tetap saja belum membatasi brute force, tambahkan rate limit per-IP saat API dibuka ke trafik publik.`
- **Logout** publik dan idempoten: hapus sesi jika cookie valid, clear cookie dengan atribut yang sama, balas `204`.
- **Middleware `requireAuth`** dipasang di router setelah route publik (`health`, `auth/login`, `auth/logout`), sehingga `auth/me` dan semua route data (termasuk route baru nanti) otomatis terlindungi. Mengisi `req.user = { id, username }`.
- **Validasi login** lewat Joi di `lib/validation.js` (`validateLoginPayload`): `username` string trim 1–60, `password` string 1–200; gagal → `ValidationError` 400 dengan `field`.
- **CORS & cookie:** `cors()` diberi `credentials: true`; `allowedHeaders` tetap `["Content-Type"]` (browser mengirim Cookie otomatis). `createApp` menerima opsi `cookieSecure` dan `cookieSameSite`; `sameSite` divalidasi salah satu dari `lax|strict|none`, dan `none` mewajibkan `cookieSecure: true`.
- **Frontend:** `apiClient` memakai `withCredentials: true`. Response interceptor mendeteksi 401 (kecuali endpoint login) lalu memanggil `window.dispatchEvent(new Event("auth-expired"))`; `App` mendengarkan event itu, mengosongkan state, dan menampilkan Login. Error jaringan saat mount → boot error dengan tombol Retry (bukan snapshot statis).
- **Snapshot publik dihapus:** `frontend/public/data/customers.json` dihapus; `loadDataset()` tidak lagi fallback ke file statis; status `apiConnected` tetap `true` karena data hanya datang dari API.
- **UI sesi:** blok user di sidebar menampilkan `username` + label `Admin`, inisial avatar 2 huruf pertama username (Topbar dan Sidebar), dan tombol Sign out (ikon `LogOut`) menggantikan `MoreHorizontal` di blok user; drawer mobile memakai konten yang sama.

## What's left to builder

Tidak ada keputusan terbuka. Urutan implementasi, nama file, signature, dan test ada di plan `docs/superpowers/plans/2026-12-18-login.md`.

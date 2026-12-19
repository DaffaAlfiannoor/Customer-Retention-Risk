# Sidebar Mobile — Design

Tanggal: 2026-12-04

## Intent

Pada layar ≤720px, [styles.css](../../../frontend/src/styles.css) menyembunyikan `.sidebar` sehingga tidak ada cara berpindah halaman, membuka Settings, atau How it works. Tujuan: sidebar versi HP.

## Goals

- Drawer navigasi dari kiri yang memuat item dan aksi yang sama dengan sidebar desktop.
- Ditutup lewat tombol Close, Escape, dan klik backdrop.
- Fokus dikelola browser lewat native modal `<dialog>`; halaman di belakang inert.
- Halaman aktif ditandai `aria-current="page"` (bukan warna saja) dan kelas `.active`.
- Sidebar desktop tidak berubah.

## Non-goals

- Gesture swipe, animasi slide, bottom navigation.
- Perubahan routing, data, atau tata letak desktop.

## Approaches considered

1. **Drawer modal `<dialog>` — dipilih.** Mengikuti pola `navigation-drawer`: `showModal()` memberi inert, focus trap, Escape, dan pengembalian fokus secara native. Paling sedikit kode dan paling aksesibel.
2. **Bottom navigation.** Cepat diakses tetapi bukan sidebar dan sulit menampung Settings serta How it works.
3. **Menu inline di bawah topbar.** Menggeser konten dan tidak mempertahankan pola sidebar.

## Decisions

- Sidebar desktop dan drawer berbagi satu variabel `content` di komponen `Sidebar`, agar daftar item tidak diduplikasi.
- State `navOpen` di `App.tsx`; trigger di `Topbar`; `onClose` dialog menyinkronkan state saat ditutup native.
- Breakpoint tetap `@media(max-width:720px)` dan token warna yang sudah ada.
- Tanpa dependency baru dan tanpa test runner baru; verifikasi lewat `npm run build` dan pengecekan browser.
- Aksi dari drawer (navigasi, Settings, How it works) menutup drawer lebih dulu karena `<dialog>` berada di top layer dan akan menimpa overlay biasa.

## Constraints

- URL dan alur routing yang ada tetap dipakai.
- Tombol trigger tersembunyi di desktop; drawer tidak dapat dibuka dari UI desktop.

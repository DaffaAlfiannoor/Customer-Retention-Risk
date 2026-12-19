# Sidebar Navigasi Mobile Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menambahkan drawer navigasi yang dapat dibuka di layar ≤720px, memakai item dan aksi yang sama dengan sidebar desktop.

**Architecture:** `Sidebar` merender satu variabel `content` ke sidebar desktop dan ke `<dialog>` mobile. Drawer dibuka dengan `showModal()` sehingga browser menangani inert, focus trap, Escape, dan pengembalian fokus. `App` memegang state `navOpen`; `Topbar` memegang tombol pemicu.

**Tech Stack:** React 19, TypeScript, Vite, CSS token yang ada, lucide-react. Tanpa dependency baru.

**Spec:** `docs/superpowers/specs/2026-12-04-mobile-sidebar-design.md`

## Global Constraints

- Jangan menambah dependency; proyek tidak punya test runner dan rencana ini tidak menambahkannya.
- Breakpoint mobile yang sudah ada: `@media(max-width:720px)`.
- Gunakan token warna di `frontend/src/styles.css`; satu-satunya nilai hardcoded adalah backdrop `rgba(23,36,58,.34)` yang meniru `.modal-backdrop`.
- UI copy tetap bahasa Inggris, konsisten dengan UI yang ada.
- Jangan mengubah routing, URL, atau perilaku sidebar desktop.
- Jangan commit atau push kecuali pengguna meminta.

## Review Focus

- Trigger tersembunyi di desktop: sidebar tidak berubah, drawer tidak dapat dibuka dari UI.
- Escape saat drawer terbuka: dialog tertutup dan `aria-expanded` kembali `false`.
- Klik area backdrop: drawer tertutup; klik di dalam sheet tidak menutup.
- Klik item navigasi atau Settings/How it works: drawer tertutup lebih dulu, lalu aksi berjalan dan overlay tidak tertimpa top layer.
- Fokus saat drawer dibuka: berada di tombol Close, lalu kembali ke trigger saat ditutup.

---

### Task 1: Implementasi drawer, trigger, dan gaya

**Files:**
- Modify: `frontend/src/components.tsx:1-60`
- Modify: `frontend/src/App.tsx:24-35`, `frontend/src/App.tsx:137-155`
- Modify: `frontend/src/styles.css` (tambahkan blok di akhir file)

**Interfaces:**
- Consumes: `Page`, `onNavigate`, `onHowItWorks`, `onSettings`, `followUpCount` yang sudah ada di `Sidebar`; `onSearch`, `onNotifications`, `onSettings`, `notificationCount`, `notificationsOpen` yang sudah ada di `Topbar`.
- Produces:
  - `Sidebar` menerima `navOpen: boolean` dan `onNavClose: () => void`.
  - `Topbar` menerima `onMenu: () => void` dan `navOpen: boolean`.
  - `<dialog id="mobile-nav">` dengan kelas `mobile-drawer`, nama aksesibel `aria-label="Navigation"`.
  - Tombol trigger berkelas `menu-trigger` dengan `aria-controls="mobile-nav"`.

- [ ] **Step 1: Perbarui import di `components.tsx`**

Ganti baris import React dan daftar ikon lucide menjadi:

```tsx
import React, { useEffect, useRef, useState } from 'react';
import {
  Activity, ArrowUpRight, Bell, CalendarDays, ChevronRight, CircleHelp, ClipboardList,
  Dumbbell, HeartPulse, LayoutDashboard, Menu, MessageSquareText, MoreHorizontal, Search,
  Settings, Sparkles, Users, X, Zap,
} from 'lucide-react';
```

- [ ] **Step 2: Ganti komponen `Sidebar` dengan versi drawer**

Ganti seluruh fungsi `Sidebar` (`components.tsx` baris 12-42) dengan:

```tsx
export function Sidebar({ page, onNavigate, followUpCount, onHowItWorks, onSettings, navOpen, onNavClose }: {
  page: Page; onNavigate: (p: Page) => void; followUpCount: number;
  onHowItWorks: () => void; onSettings: () => void;
  navOpen: boolean; onNavClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (navOpen && !dialog.open) dialog.showModal();
    if (!navOpen && dialog.open) dialog.close();
  }, [navOpen]);

  const close = () => dialogRef.current?.close();
  const items: [Page, typeof LayoutDashboard][] = [
    ['Overview', LayoutDashboard], ['Customers', Users], ['Follow-ups', MessageSquareText], ['Activity', Activity],
  ];
  const content = (
    <>
      <div className="brand"><div className="brand-mark"><Dumbbell size={19} /></div><span>gymnasyum<span className="brand-dot">.</span></span></div>
      <div className="studio-label">STUDIO PULSE</div>
      <nav aria-label="Primary">
        {items.map(([label, Icon]) => (
          <button
            key={label}
            className={page === label ? 'nav-item active' : 'nav-item'}
            aria-current={page === label ? 'page' : undefined}
            onClick={() => { close(); onNavigate(label); }}
          >
            <Icon size={18} /><span>{label}</span>
            {label === 'Follow-ups' && followUpCount > 0 && <em>{followUpCount}</em>}
          </button>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <button className="nav-item" onClick={() => { close(); onHowItWorks(); }}><CircleHelp size={18} /><span>How it works</span></button>
        <button className="nav-item" onClick={() => { close(); onSettings(); }}><Settings size={18} /><span>Settings</span></button>
        <div className="user">
          <div className="avatar avatar-small">AN</div>
          <div><strong>Andi Nurhayati</strong><small>Admin</small></div>
          <MoreHorizontal size={17} />
        </div>
      </div>
    </>
  );
  return (
    <>
      <aside className="sidebar">{content}</aside>
      <dialog
        id="mobile-nav"
        ref={dialogRef}
        className="mobile-drawer"
        aria-label="Navigation"
        onClose={onNavClose}
        onClick={(event) => { if (event.target === event.currentTarget) close(); }}
      >
        <div className="drawer-sheet">
          <button className="drawer-close" aria-label="Close menu" onClick={close}><X size={18} /></button>
          {content}
        </div>
      </dialog>
    </>
  );
}
```

Catatan: tombol Close sengaja menjadi elemen fokus pertama di dalam dialog; `showModal()` memfokuskannya otomatis.

- [ ] **Step 3: Tambahkan trigger di `Topbar`**

Ganti seluruh fungsi `Topbar` (`components.tsx` baris 44-60) dengan:

```tsx
export function Topbar({ onSearch, onNotifications, onSettings, notificationCount, notificationsOpen, onMenu, navOpen }: {
  onSearch: () => void; onNotifications: () => void; onSettings: () => void;
  notificationCount: number; notificationsOpen: boolean;
  onMenu: () => void; navOpen: boolean;
}) {
  return (
    <header className="topbar">
      <div className="mobile-head">
        <button className="icon-button menu-trigger" onClick={onMenu} aria-label="Menu" aria-expanded={navOpen} aria-controls="mobile-nav">
          <Menu size={18} />
        </button>
        <div className="mobile-brand"><div className="brand-mark"><Dumbbell size={17} /></div><b>gymnasyum<span className="brand-dot">.</span></b></div>
      </div>
      <div className="topbar-actions">
        <button className="icon-button" onClick={onSearch} title="Search customers"><Search size={18} /></button>
        <button className={notificationsOpen ? 'icon-button notification active' : 'icon-button notification'} onClick={onNotifications} title="Notifications">
          <Bell size={18} />{notificationCount > 0 && <i />}
        </button>
        <button className="avatar" onClick={onSettings} title="Settings">AN</button>
      </div>
    </header>
  );
}
```

- [ ] **Step 4: Tambahkan state dan props di `App.tsx`**

Tambahkan state setelah baris `const [overlay, setOverlay] = useState<Overlay>(null);`:

```tsx
const [navOpen, setNavOpen] = useState(false);
```

Pada pemakaian `<Sidebar ... />`, tambahkan dua props:

```tsx
navOpen={navOpen} onNavClose={() => setNavOpen(false)}
```

Pada pemakaian `<Topbar ... />`, tambahkan dua props:

```tsx
onMenu={() => { setOverlay(null); setNavOpen(true); }}
navOpen={navOpen}
```

- [ ] **Step 5: Tambahkan blok CSS di akhir `styles.css`**

```css
/* --- mobile navigation drawer --- */
.mobile-head{display:flex;align-items:center;gap:4px}
.menu-trigger{display:none}
.mobile-drawer{position:fixed;inset:0;width:auto;height:auto;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent}
.mobile-drawer::backdrop{background:rgba(23,36,58,.34)}
.drawer-sheet{position:relative;width:min(232px,82dvw);height:100dvh;box-sizing:border-box;background:var(--dark-surface);color:var(--on-dark);padding:27px 16px 20px;display:flex;flex-direction:column;overflow-y:auto}
.drawer-sheet nav{display:grid;gap:4px}
.drawer-sheet .brand{padding-right:34px}
.drawer-close{position:absolute;top:18px;right:14px;padding:7px;border-radius:8px;background:transparent;color:var(--on-dark-muted);display:grid;place-items:center}
.drawer-close:hover{background:rgba(255,255,255,.1);color:var(--on-dark)}
@media(max-width:720px){.menu-trigger{display:grid}}
```

- [ ] **Step 6: Jalankan build**

Run: `cd frontend && npm run build`
Expected: exit code 0; `tsc -b` dan `vite build` selesai tanpa error.

---

### Task 2: Verifikasi di browser

**Files:**
- Test: tidak ada file test; verifikasi manual/otomatis lewat browser.

**Interfaces:**
- Consumes: hasil Task 1.
- Produces: bukti perilaku (screenshot/snapshot) untuk lima butir Review Focus.

- [ ] **Step 1: Jalankan dev server**

Run: `cd frontend && npm run dev` (di background)
Expected: server siap di `http://localhost:5173/`.

- [ ] **Step 2: Cek tampilan mobile**

Dengan Playwright: `browser_resize` ke 390×844, lalu `browser_navigate` ke `http://localhost:5173/`.
Expected: tombol menu terlihat di kiri topbar; sidebar desktop tidak terlihat.

- [ ] **Step 3: Buka drawer dan cek fokus**

`browser_click` tombol `aria-label="Menu"`, lalu `browser_snapshot` dan `browser_evaluate` dengan `() => ({ label: document.activeElement?.getAttribute('aria-label'), expanded: document.querySelector('[aria-controls="mobile-nav"]')?.getAttribute('aria-expanded') })`.
Expected: dialog `Navigation` terbuka, item Overview/Customers/Follow-ups/Activity, Settings, How it works terlihat; hasil evaluate `{ label: 'Close menu', expanded: 'true' }`.

- [ ] **Step 4: Navigasi dari drawer**

Klik `Customers`.
Expected: URL menjadi `/Customers`, drawer tertutup, tombol Customers memakai `aria-current="page"` dan kelas `active`, `aria-expanded="false"`.

- [ ] **Step 5: Cek Escape dan backdrop**

Buka drawer lagi, tekan `Escape`.
Expected: drawer tertutup, `aria-expanded="false"`, fokus kembali ke tombol Menu.

Buka lagi, lalu `browser_run_code_unsafe` dengan `async (page) => page.mouse.click(350, 400)`.
Expected: drawer tertutup.

- [ ] **Step 6: Cek aksi dari drawer**

Buka drawer, klik `Settings`.
Expected: drawer tertutup dan dialog Settings tampil di atas (tidak tertimpa drawer).

Ulangi untuk `How it works`.

- [ ] **Step 7: Cek desktop tidak berubah**

`browser_resize` ke 1280×800.
Expected: sidebar desktop tampil seperti sebelumnya; `menu-trigger` tidak terlihat; drawer tidak dapat dibuka.

- [ ] **Step 8: Build ulang**

Run: `cd frontend && npm run build`
Expected: exit code 0.

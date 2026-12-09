import { useEffect, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import type { Customer, Dataset, Theme } from './data';
import {
  applyTheme,
  getLatestUpdateDate,
  loadAddedCustomers,
  loadDataset,
  loadReviewedFallback,
  readTheme,
  saveAddedCustomers,
  saveFollowUpApi,
  saveReviewedFallback,
  systemPrefersDark,
} from './data';
import type { Lang } from './i18n';
import { COPY, readLang, saveLang } from './i18n';
import type { Page } from './components';
import { Sidebar, Topbar } from './components';
import { AddCustomerDialog, HowItWorksDialog, NotificationsPanel, SearchDialog, SettingsDialog, buildNotices } from './overlays';
import { Overview } from './pages/Overview';
import { Customers } from './pages/Customers';
import { FollowUps } from './pages/FollowUps';
import { Activity } from './pages/Activity';

type Overlay = 'notifications' | 'search' | 'settings' | 'how' | 'add-customer' | null;

const PAGES: Page[] = ['Overview', 'Customers', 'Follow-ups', 'Activity'];

function pageFromUrl(): Page {
  const segment = window.location.pathname.replace(/^\/+|\/+$/g, '').split('/')[0];
  const fromPath = PAGES.find((p) => p.toLowerCase() === segment.toLowerCase());
  if (fromPath) return fromPath;
  const param = new URLSearchParams(window.location.search).get('page');
  return PAGES.find((p) => p.toLowerCase() === param?.toLowerCase()) ?? 'Overview';
}

export default function App() {
  const [dataset, setDataset] = useState<Dataset | null>(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState<Page>(pageFromUrl);
  const [selectedId, setSelectedId] = useState('');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [reviewed, setReviewed] = useState<Record<string, boolean>>({});
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [addedCustomers, setAddedCustomers] = useState<Customer[]>(loadAddedCustomers);
  const [pageSize, setPageSize] = useState(50);
  const [theme, setTheme] = useState<Theme>(readTheme);
  const [lang, setLang] = useState<Lang>(readLang);
  const [signedOut, setSignedOut] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const draftTimers = useRef<Record<string, number>>({});

  useEffect(() => {
    loadDataset()
      .then((data) => {
        if (data.apiConnected) {
          setDataset(data);
          setDrafts(data.drafts ?? {});
          setReviewed(data.reviewed ?? {});
          const top = [...data.customers].sort((a, b) => b.probability - a.probability)[0];
          if (top) setSelectedId(top.id);
          return;
        }
        const stored = loadAddedCustomers();
        const existingIds = new Set(data.customers.map((c) => c.id.toUpperCase()));
        const uniqueStored = stored.filter((c) => !existingIds.has(c.id.toUpperCase()));
        const merged = [...uniqueStored, ...data.customers];
        setDataset({ ...data, meta: { ...data.meta, totalCustomers: merged.length }, customers: merged });
        setReviewed(loadReviewedFallback());
        const top = [...merged].sort((a, b) => b.probability - a.probability)[0];
        if (top) setSelectedId(top.id);
      })
      .catch((reason: Error) => setError(reason.message));
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOverlay(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Keep the URL path in sync so every screen has a clean linkable URL.
  useEffect(() => {
    const targetPath = page === 'Overview' ? '/' : `/${page}`;
    if (window.location.pathname !== targetPath || window.location.search) {
      window.history.pushState(null, '', targetPath);
    }
  }, [page]);

  useEffect(() => {
    const onPopState = () => setPage(pageFromUrl());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => { applyTheme(theme); }, [theme]);

  // Stay in sync when another tab changes the override.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'color-scheme') setTheme(readTheme());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  if (signedOut) {
    const tAuth = COPY[lang].auth;
    return (
      <div className="boot-state">
        <div className="panel auth-card">
          <div className="brand-mark"><span aria-hidden="true">g</span></div>
          <h1>{tAuth.signedOutTitle}</h1>
          <p>{tAuth.signedOutBody}</p>
          <button className="primary-button" onClick={() => setSignedOut(false)}>{tAuth.signIn}</button>
        </div>
      </div>
    );
  }
  if (error) {
    return <div className="boot-state"><h1>Data not found</h1><p>{error}</p><code>python data_science/scripts/export_frontend_data.py</code></div>;
  }
  if (!dataset) return <div className="boot-state"><div className="brand-mark">g</div><p>Loading customers…</p></div>;

  const isDark = theme === 'dark' || (theme === 'system' && systemPrefersDark());
  const toggleTheme = () => setTheme(isDark ? 'light' : 'dark');
  const changeLang = (next: Lang) => {
    setLang(next);
    saveLang(next);
  };
  const latestDate = getLatestUpdateDate(dataset, lastUpdatedAt);

  const selected = dataset.customers.find((c) => c.id === selectedId) ?? dataset.customers[0];
  const onDraft = (id: string, text: string) => {
    setDrafts((current) => ({ ...current, [id]: text }));
    setLastUpdatedAt(new Date().toISOString());
    if (dataset.apiConnected) {
      window.clearTimeout(draftTimers.current[id]);
      draftTimers.current[id] = window.setTimeout(() => {
        saveFollowUpApi(id, { draft: text }).catch(() => {});
      }, 500);
    }
  };
  const onReviewed = (id: string, value: boolean) => {
    setReviewed((current) => {
      const next = { ...current, [id]: value };
      if (!dataset.apiConnected) saveReviewedFallback(next);
      return next;
    });
    setLastUpdatedAt(new Date().toISOString());
    if (dataset.apiConnected) {
      saveFollowUpApi(id, { reviewed: value }).catch(() => {});
    }
  };
  const openFollowUp = () => setPage('Follow-ups');
  const draftCount = Object.keys(drafts).length;
  const unreviewedDraftCount = Object.keys(drafts).filter((id) => !reviewed[id]).length;
  const reviewedCount = Object.values(reviewed).filter(Boolean).length;
  const notices = buildNotices(dataset, reviewed, lang);

  const pickCustomer = (customer: Customer) => {
    setSelectedId(customer.id);
    setOverlay(null);
    setPage('Customers');
  };

  const onAddCustomer = (customer: Customer) => {
    const stamped = { ...customer, updatedAt: customer.updatedAt ?? new Date().toISOString() };
    setLastUpdatedAt(stamped.updatedAt);
    if (!dataset.apiConnected) {
      const nextAdded = [stamped, ...addedCustomers];
      setAddedCustomers(nextAdded);
      saveAddedCustomers(nextAdded);
    }
    setDataset((current) => {
      if (!current) return current;
      const customers = [stamped, ...current.customers];
      return { ...current, meta: { ...current.meta, totalCustomers: customers.length }, customers };
    });
    setSelectedId(stamped.id);
    setOverlay(null);
  };

  const shared = {
    dataset, selected, onSelect: (c: Customer) => setSelectedId(c.id),
    drafts, onDraft, reviewed, onReviewed, onOpenFollowUp: openFollowUp,
  };
  return (
    <div className="app">
      <Sidebar
        page={page} onNavigate={setPage} followUpCount={unreviewedDraftCount}
        onHowItWorks={() => setOverlay('how')} onSettings={() => setOverlay('settings')}
        onLogout={() => setSignedOut(true)}
        mobileOpen={mobileMenuOpen} onCloseMobile={() => setMobileMenuOpen(false)}
        lang={lang}
      />
      <main className="main">
        <Topbar
          onOpenMenu={() => setMobileMenuOpen(true)}
          onSearch={() => setOverlay('search')}
          onNotifications={() => setOverlay(overlay === 'notifications' ? null : 'notifications')}
          notificationCount={notices.length}
          notificationsOpen={overlay === 'notifications'}
          lang={lang}
          onLangChange={changeLang}
          isDark={isDark}
          onToggleTheme={toggleTheme}
        />
        {page === 'Overview' && <Overview {...shared} onOpenCustomers={() => setPage('Customers')} lang={lang} latestDate={latestDate} />}
        {page === 'Customers' && <Customers {...shared} pageSize={pageSize} onPageSize={setPageSize} onOpenAddCustomer={() => setOverlay('add-customer')} lang={lang} latestDate={latestDate} />}
        {page === 'Follow-ups' && <FollowUps {...shared} lang={lang} />}
        {page === 'Activity' && <Activity dataset={dataset} lang={lang} latestDate={latestDate} />}
        <footer>
          <span>Gymnasyum Pulse · {dataset.meta.totalCustomers.toLocaleString()} {lang === 'id' ? 'pelanggan' : 'customers'} · {latestDate.slice(0, 10)}</span>
          <span
            className="footer-model-info"
            tabIndex={0}
            title={`${dataset.meta.modelName} · ${lang === 'id' ? 'data sintetis · tinjauan admin diperlukan.' : 'synthetic data · admin review required.'}`}
          >
            <Info size={13} />
            <span>{lang === 'id' ? 'Tentang model' : 'About model'}</span>
            <span className="footer-tooltip" role="tooltip">
              {dataset.meta.modelName} · {lang === 'id' ? 'data sintetis · tinjauan admin diperlukan.' : 'synthetic data · admin review required.'}
            </span>
          </span>
        </footer>
      </main>

      {overlay === 'notifications' && (
        <NotificationsPanel notices={notices} onClose={() => setOverlay(null)} onSelect={pickCustomer} onOpenFollowUp={() => { setOverlay(null); openFollowUp(); }} lang={lang} />
      )}
      {overlay === 'search' && <SearchDialog dataset={dataset} onClose={() => setOverlay(null)} onSelect={pickCustomer} lang={lang} />}
      {overlay === 'settings' && (
        <SettingsDialog
          onClose={() => setOverlay(null)}
          summary={{ total: dataset.meta.totalCustomers, drafts: draftCount, reviewed: reviewedCount }}
          lang={lang}
        />
      )}
      {overlay === 'how' && <HowItWorksDialog onClose={() => setOverlay(null)} cutoff={latestDate.slice(0, 10)} horizon={dataset.meta.horizon} lang={lang} />}
      {overlay === 'add-customer' && <AddCustomerDialog dataset={dataset} onClose={() => setOverlay(null)} onAdd={onAddCustomer} lang={lang} />}
    </div>
  );
}

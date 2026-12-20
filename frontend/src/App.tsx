import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import type { Customer, Dataset, SessionUser, Theme } from './data';
import {
  applyTheme,
  draftFor,
  extractApiError,
  fetchMeApi,
  generateFollowUpApi,
  getLatestUpdateDate,
  loadAddedCustomers,
  loadDataset,
  logoutApi,
  readTheme,
  saveAddedCustomers,
  saveFollowUpApi,
  saveReviewedFallback,
  systemPrefersDark,
  updateCustomerNameApi,
} from './data';
import type { Lang } from './i18n';
import { readLang, saveLang } from './i18n';
import type { Page } from './components';
import { Sidebar, Topbar } from './components';
import { Login } from './Login';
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
  const [saveError, setSaveError] = useState('');
  const [page, setPage] = useState<Page>(pageFromUrl);
  const [selectedId, setSelectedId] = useState('');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [reviewed, setReviewed] = useState<Record<string, boolean>>({});
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [addedCustomers, setAddedCustomers] = useState<Customer[]>(loadAddedCustomers);
  const [pageSize, setPageSize] = useState(50);
  const [theme, setTheme] = useState<Theme>(readTheme);
  const [lang, setLang] = useState<Lang>(readLang);
  const [user, setUser] = useState<SessionUser | null | undefined>(undefined);
  const [lastUpdatedAt, setLastUpdatedAt] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const draftTimers = useRef<Record<string, number>>({});

  const changeLang = (next: Lang) => {
    setLang(next);
    saveLang(next);
  };

  const loadData = () =>
    loadDataset()
      .then((data) => {
        setDataset(data);
        setDrafts(data.drafts ?? {});
        setReviewed(data.reviewed ?? {});
        const top = [...data.customers].sort((a, b) => b.probability - a.probability)[0];
        if (top) setSelectedId(top.id);
        setError('');
      })
      .catch((reason: Error) => setError(reason.message));

  const resetSession = () => {
    Object.values(draftTimers.current).forEach((timer) => window.clearTimeout(timer));
    draftTimers.current = {};
    setUser(null);
    setDataset(null);
    setDrafts({});
    setReviewed({});
    setSelectedId('');
    setLastUpdatedAt('');
    setError('');
    setSaveError('');
    setOverlay(null);
    setMobileMenuOpen(false);
  };

  const checkSession = () => {
    fetchMeApi()
      .then((me) => {
        setUser(me);
        return loadData();
      })
      .catch((reason) => {
        if (axios.isAxiosError(reason) && reason.response?.status === 401) {
          setUser(null);
          return;
        }
        setError(reason instanceof Error ? reason.message : 'Request failed');
      });
  };

  const handleSignedIn = (me: SessionUser) => {
    setUser(me);
    setError('');
    void loadData();
  };

  const handleLogout = () => {
    logoutApi()
      .catch(() => {})
      .finally(resetSession);
  };

  useEffect(() => {
    checkSession();
  }, []);

  useEffect(() => {
    window.addEventListener('auth-expired', resetSession);
    return () => window.removeEventListener('auth-expired', resetSession);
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

  if (user === null) {
    return <Login lang={lang} onLangChange={changeLang} onSignedIn={handleSignedIn} />;
  }
  if (error) {
    return (
      <div className="boot-state">
        <h1>Could not load data</h1>
        <p>{error}</p>
        <button
          className="primary-button"
          onClick={() => { setError(''); if (user) void loadData(); else checkSession(); }}
        >
          Retry
        </button>
      </div>
    );
  }
  if (user === undefined || !dataset) return <div className="boot-state"><div className="brand-mark">g</div><p>Loading customers…</p></div>;

  const isDark = theme === 'dark' || (theme === 'system' && systemPrefersDark());
  const toggleTheme = () => setTheme(isDark ? 'light' : 'dark');
  const latestDate = getLatestUpdateDate(dataset, lastUpdatedAt);

  const selected = dataset.customers.find((c) => c.id === selectedId) ?? dataset.customers[0];
  const onDraft = (id: string, text: string) => {
    setDrafts((current) => ({ ...current, [id]: text }));
    setLastUpdatedAt(new Date().toISOString());
    if (dataset.apiConnected) {
      window.clearTimeout(draftTimers.current[id]);
      draftTimers.current[id] = window.setTimeout(() => {
        saveFollowUpApi(id, { draft: text })
          .then(() => setSaveError(''))
          .catch((reason) => {
            if (!(axios.isAxiosError(reason) && reason.response?.status === 401)) {
              setSaveError(reason instanceof Error ? reason.message : 'Could not save follow-up draft.');
            }
          });
      }, 500);
    }
  };
  const onGenerateDraft = async (customer: Customer) => {
    if (!dataset.apiConnected) {
      onDraft(customer.id, draftFor(customer));
      return;
    }
    try {
      const result = await generateFollowUpApi(customer.id);
      setDrafts((current) => ({ ...current, [customer.id]: result.draft }));
      setLastUpdatedAt(new Date().toISOString());
      setSaveError('');
    } catch (reason) {
      setSaveError(extractApiError(reason, 'Could not generate follow-up draft.'));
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
      saveFollowUpApi(id, { reviewed: value })
        .then(() => setSaveError(''))
        .catch((reason) => {
          if (!(axios.isAxiosError(reason) && reason.response?.status === 401)) {
            setSaveError(reason instanceof Error ? reason.message : 'Could not update review status.');
          }
        });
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

  const onRenameCustomer = (id: string, name: string) => {
    const existing = dataset.customers.find((c) => c.id === id);
    if (!existing) return;
    const update = (nextName: string) => setDataset((current) => {
      if (!current) return current;
      return { ...current, customers: current.customers.map((c) => (c.id === id ? { ...c, name: nextName } : c)) };
    });
    if (!dataset.apiConnected) {
      update(name);
      return;
    }
    setSaveError('');
    updateCustomerNameApi(id, name)
      .then((updated) => update(updated.name ?? ''))
      .catch((reason) => {
        if (!(axios.isAxiosError(reason) && reason.response?.status === 401)) {
          setSaveError(extractApiError(reason, 'Could not update customer name.'));
        }
      });
  };

  const shared = {
    dataset, selected, onSelect: (c: Customer) => setSelectedId(c.id),
    drafts, onDraft, reviewed, onReviewed, onOpenFollowUp: openFollowUp,
    onRename: onRenameCustomer,
  };
  return (
    <div className="app">
      <Sidebar
        page={page} onNavigate={setPage} followUpCount={unreviewedDraftCount}
        onHowItWorks={() => setOverlay('how')} onSettings={() => setOverlay('settings')}
        username={user.username} onLogout={handleLogout}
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
        {saveError && (
          <div className="save-error" role="alert">
            <span>{saveError}</span>
            <button type="button" onClick={() => setSaveError('')}>Dismiss</button>
          </div>
        )}
        {page === 'Overview' && <Overview {...shared} onOpenCustomers={() => setPage('Customers')} lang={lang} latestDate={latestDate} />}
        {page === 'Customers' && <Customers {...shared} pageSize={pageSize} onPageSize={setPageSize} onOpenAddCustomer={() => setOverlay('add-customer')} lang={lang} latestDate={latestDate} />}
        {page === 'Follow-ups' && <FollowUps {...shared} onGenerateDraft={onGenerateDraft} lang={lang} />}
        {page === 'Activity' && <Activity dataset={dataset} lang={lang} latestDate={latestDate} />}
        <footer>
          <span>Gymnasyum Pulse · {dataset.meta.totalCustomers.toLocaleString()} {lang === 'id' ? 'pelanggan' : 'customers'} · {latestDate.slice(0, 10)}</span>
          <span>{dataset.meta.modelName} · {lang === 'id' ? 'data sintetis · tinjauan admin diperlukan.' : 'synthetic data · admin review required.'}</span>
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

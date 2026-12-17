import { useEffect, useRef, useState } from 'react';
import type { Customer, Dataset, Theme } from './data';
import { applyTheme, draftFor, extractApiError, generateFollowUpApi, loadAddedCustomers, loadDataset, readTheme, saveAddedCustomers, saveFollowUpApi } from './data';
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
  const [saveError, setSaveError] = useState('');
  const [page, setPage] = useState<Page>(pageFromUrl);
  const [selectedId, setSelectedId] = useState('');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [reviewed, setReviewed] = useState<Record<string, boolean>>({});
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [navOpen, setNavOpen] = useState(false);
  const [addedCustomers, setAddedCustomers] = useState<Customer[]>(loadAddedCustomers);
  const [pageSize, setPageSize] = useState(50);
  const [theme, setTheme] = useState<Theme>(readTheme);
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

  if (error) {
    return (
      <div className="boot-state">
        <h1>Data not found</h1>
        <p>{error}</p>
        <code>cd backend && npm start</code>
        <button className="primary-button" onClick={() => window.location.reload()}>Retry</button>
      </div>
    );
  }
  if (!dataset) return <div className="boot-state"><div className="brand-mark">g</div><p>Loading customers…</p></div>;

  const selected = dataset.customers.find((c) => c.id === selectedId) ?? dataset.customers[0];
  const onDraft = (id: string, text: string) => {
    setDrafts((current) => ({ ...current, [id]: text }));
    if (dataset.apiConnected) {
      window.clearTimeout(draftTimers.current[id]);
      draftTimers.current[id] = window.setTimeout(() => {
        saveFollowUpApi(id, { draft: text })
          .then(() => setSaveError(''))
          .catch((reason) => setSaveError(extractApiError(reason, 'Could not save follow-up draft.')));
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
      setSaveError('');
    } catch (reason) {
      setSaveError(extractApiError(reason, 'Could not generate follow-up draft.'));
    }
  };
  const onReviewed = (id: string, value: boolean) => {
    setReviewed((current) => ({ ...current, [id]: value }));
    if (dataset.apiConnected) {
      saveFollowUpApi(id, { reviewed: value })
        .then(() => setSaveError(''))
        .catch((reason) => setSaveError(extractApiError(reason, 'Could not update review status.')));
    }
  };
  const openFollowUp = () => setPage('Follow-ups');
  const draftCount = Object.keys(drafts).length;
  const reviewedCount = Object.values(reviewed).filter(Boolean).length;
  const notices = buildNotices(dataset, reviewed);

  const pickCustomer = (customer: Customer) => {
    setSelectedId(customer.id);
    setOverlay(null);
    setPage('Customers');
  };

  const onAddCustomer = (customer: Customer) => {
    if (!dataset.apiConnected) {
      const nextAdded = [customer, ...addedCustomers];
      setAddedCustomers(nextAdded);
      saveAddedCustomers(nextAdded);
    }
    setDataset((current) => {
      if (!current) return current;
      const customers = [customer, ...current.customers];
      return { ...current, meta: { ...current.meta, totalCustomers: customers.length }, customers };
    });
    setSelectedId(customer.id);
    setOverlay(null);
  };

  const shared = {
    dataset, selected, onSelect: (c: Customer) => setSelectedId(c.id),
    drafts, onDraft, reviewed, onReviewed, onOpenFollowUp: openFollowUp,
  };
  return (
    <div className="app">
      <Sidebar
        page={page} onNavigate={setPage} followUpCount={draftCount}
        onHowItWorks={() => setOverlay('how')} onSettings={() => setOverlay('settings')}
        navOpen={navOpen} onNavClose={() => setNavOpen(false)}
      />
      <main className="main">
        <Topbar
          onSearch={() => setOverlay('search')}
          onNotifications={() => setOverlay(overlay === 'notifications' ? null : 'notifications')}
          onSettings={() => setOverlay('settings')}
          onMenu={() => { setOverlay(null); setNavOpen(true); }}
          notificationCount={notices.filter((n) => n.customers.length > 0).length}
          notificationsOpen={overlay === 'notifications'}
          navOpen={navOpen}
        />
        {!dataset.apiConnected && (
          <div className="banner banner-warning" role="status">
            Offline snapshot — the API is unreachable. New customers and drafts stay in this browser only.
          </div>
        )}
        {saveError && (
          <div className="banner banner-error" role="alert">
            <span>{saveError}</span>
            <button type="button" onClick={() => setSaveError('')}>Dismiss</button>
          </div>
        )}
        {page === 'Overview' && <Overview {...shared} onOpenCustomers={() => setPage('Customers')} />}
        {page === 'Customers' && <Customers {...shared} pageSize={pageSize} onOpenAddCustomer={() => setOverlay('add-customer')} />}
        {page === 'Follow-ups' && <FollowUps {...shared} onGenerateDraft={onGenerateDraft} />}
        {page === 'Activity' && <Activity dataset={dataset} />}
        <footer>
          <span>Gymnasyum Pulse · {dataset.meta.totalCustomers.toLocaleString()} customers · cutoff {dataset.meta.cutoff}</span>
          <span>Model score from {dataset.meta.modelName} · synthetic data · admin review required.</span>
        </footer>
      </main>

      {overlay === 'notifications' && (
        <NotificationsPanel notices={notices} onClose={() => setOverlay(null)} onSelect={pickCustomer} onOpenFollowUp={() => { setOverlay(null); openFollowUp(); }} />
      )}
      {overlay === 'search' && <SearchDialog dataset={dataset} onClose={() => setOverlay(null)} onSelect={pickCustomer} />}
      {overlay === 'settings' && (
        <SettingsDialog
          onClose={() => setOverlay(null)}
          summary={{ total: dataset.meta.totalCustomers, drafts: draftCount, reviewed: reviewedCount, cutoff: dataset.meta.cutoff }}
          pageSize={pageSize} onPageSize={setPageSize} meta={dataset.meta}
          theme={theme} onTheme={setTheme} apiConnected={Boolean(dataset.apiConnected)}
        />
      )}
      {overlay === 'how' && <HowItWorksDialog onClose={() => setOverlay(null)} cutoff={dataset.meta.cutoff} horizon={dataset.meta.horizon} />}
      {overlay === 'add-customer' && <AddCustomerDialog dataset={dataset} onClose={() => setOverlay(null)} onAdd={onAddCustomer} />}
    </div>
  );
}

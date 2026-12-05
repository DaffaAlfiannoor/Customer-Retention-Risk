import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarClock, Check, MessageSquareText, Search } from 'lucide-react';
import type { Customer, Dataset, NewCustomerInput, ScorePreview, Theme } from './data';
import {
  buildCustomer,
  createCustomerApi,
  extractApiError,
  nextCustomerId,
  PACKAGES,
  pct,
  previewCustomerScoreApi,
  systemPrefersDark,
} from './data';
import { Modal, RiskBadge } from './components';

type Notice = { key: string; icon: React.ReactNode; title: string; detail: string; customers: Customer[] };

/** Notifications are derived from the dataset, not stored — nothing is invented. */
export function buildNotices(dataset: Dataset, reviewed: Record<string, boolean>): Notice[] {
  const customers = dataset.customers;
  const atRisk = customers.filter((c) => c.risk === 'At risk');
  const expiring = atRisk.filter((c) => c.daysToPackageExpiry <= 7);
  const noResponse = customers.filter((c) => c.noResponseCount >= 2);
  const unreviewed = customers.filter((c) => c.risk !== 'Active' && !reviewed[c.id]);

  return [
    {
      key: 'at-risk', icon: <AlertTriangle size={15} />, title: `${atRisk.length} customers are At risk`,
      detail: 'Six or more of the eight priority signals fired.', customers: atRisk,
    },
    {
      key: 'expiring', icon: <CalendarClock size={15} />, title: `${expiring.length} at-risk packages end within 7 days`,
      detail: 'Package expiry plus low usage is the strongest combination.', customers: expiring,
    },
    {
      key: 'no-response', icon: <MessageSquareText size={15} />, title: `${noResponse.length} customers have 2+ unanswered contacts`,
      detail: 'Admin reached out repeatedly without a response.', customers: noResponse,
    },
    {
      key: 'unreviewed', icon: <Check size={15} />, title: `${unreviewed.length} customers still need a review`,
      detail: 'No follow-up has been marked reviewed yet.', customers: unreviewed,
    },
  ];
}

export function NotificationsPanel({ notices, onClose, onSelect, onOpenFollowUp }: {
  notices: Notice[]; onClose: () => void; onSelect: (c: Customer) => void; onOpenFollowUp: () => void;
}) {
  return (
    <div className="notif-popover panel" role="dialog" aria-label="Notifications">
      <div className="modal-head">
        <div><h2>Notifications</h2><p>Derived from the current customer data</p></div>
        <button className="icon-button" onClick={onClose} aria-label="Close"><span className="close-x">×</span></button>
      </div>
      <div className="notif-list">
        {notices.map((notice) => (
          <button className="notif-row" key={notice.key} onClick={() => notice.customers[0] && onSelect(notice.customers[0])}>
            <span className="notif-icon">{notice.icon}</span>
            <div><strong>{notice.title}</strong><p>{notice.detail}</p></div>
          </button>
        ))}
      </div>
      <button className="notif-footer" onClick={onOpenFollowUp}>Open Follow-ups</button>
    </div>
  );
}

export function SearchDialog({ dataset, onClose, onSelect }: {
  dataset: Dataset; onClose: () => void; onSelect: (c: Customer) => void;
}) {
  const [query, setQuery] = useState('');
  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return dataset.customers.slice().sort((a, b) => b.probability - a.probability).slice(0, 6);
    return dataset.customers
      .filter((c) => c.id.toLowerCase().includes(needle) || c.coachId.toLowerCase().includes(needle))
      .sort((a, b) => b.probability - a.probability).slice(0, 8);
  }, [dataset.customers, query]);

  return (
    <Modal title="Search customers" subtitle="Type a customer ID or coach ID" onClose={onClose}>
      <label className="search-box modal-search">
        <Search size={15} />
        <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="CUST-00123 or COACH-007" aria-label="Search customers" />
      </label>
      <div className="search-results">
        {results.map((c) => (
          <button className="search-row" key={c.id} onClick={() => onSelect(c)}>
            <div className="avatar" style={{ background: c.risk === 'At risk' ? 'var(--coral)' : c.risk === 'Need attention' ? 'var(--lime)' : 'var(--subtle)' }}>{c.id.slice(-3)}</div>
            <div className="search-main"><strong>{c.id}</strong><span>{c.packageType} · {c.coachId} · attendance {pct(c.attendanceRate)}</span></div>
            <RiskBadge risk={c.risk} />
            <span className="score-chip">{pct(c.probability)}</span>
          </button>
        ))}
        {results.length === 0 && <p className="empty-note">No customer matches “{query}”.</p>}
      </div>
    </Modal>
  );
}

export function SettingsDialog({ onClose, summary, pageSize, onPageSize, meta, theme, onTheme, apiConnected }: {
  onClose: () => void;
  summary: { total: number; drafts: number; reviewed: number; cutoff: string };
  pageSize: number; onPageSize: (value: number) => void;
  meta: Dataset['meta'];
  theme: Theme; onTheme: (value: Theme) => void;
  apiConnected: boolean;
}) {
  const [systemDark, setSystemDark] = useState(systemPrefersDark);
  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  return (
    <Modal title="Settings" subtitle="Session preferences — stored in this browser" onClose={onClose}>
      <div className="settings-section">
        <h3>Appearance</h3>
        <div className="theme-choice" role="group" aria-label="Colour scheme">
          {([
            ['system', 'System', `Currently ${systemDark ? 'dark' : 'light'}`],
            ['light', 'Light', 'Always light'],
            ['dark', 'Dark', 'Always dark'],
          ] as const).map(([value, label, hint]) => (
            <button
              key={value} type="button" className="theme-option"
              aria-pressed={theme === value} onClick={() => onTheme(value)}
            >
              <strong>{label}</strong><span>{hint}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="settings-section">
        <h3>Customer table</h3>
        <label className="field-row">
          <div><strong>Rows per page</strong><span>Applies immediately to the Customers table</span></div>
          <select value={String(pageSize)} onChange={(event) => onPageSize(Number(event.target.value))}>
            {[25, 50, 100].map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
      </div>
      <div className="settings-section">
        <h3>Current session</h3>
        <div className="fact-grid">
          <div><span>Customers loaded</span><b>{summary.total.toLocaleString()}</b></div>
          <div><span>Drafts created</span><b>{summary.drafts}</b></div>
          <div><span>Marked reviewed</span><b>{summary.reviewed}</b></div>
        </div>
      </div>
      <div className="settings-section">
        <h3>Model</h3>
        <div className="fact-grid">
          <div><span>Algorithm</span><b>{meta.modelName}</b></div>
          <div><span>Validation PR-AUC</span><b>{pct(meta.modelMetrics['PR-AUC'] ?? 0)}</b></div>
          <div><span>Validation recall</span><b>{pct(meta.modelMetrics['Recall'] ?? 0)}</b></div>
        </div>
        <p className="settings-note">
          Tiers: Active below {pct(meta.thresholds.activeBelow)}, Need attention up to{' '}
          {pct(meta.thresholds.atRiskAbove)}, At risk above. Data cutoff {summary.cutoff}.
        </p>
      </div>
      <div className="settings-section">
        <h3>Data source</h3>
        <p className="settings-note">
          {apiConnected
            ? 'Served live by the Express API from SQLite.'
            : 'Static snapshot — the API is unreachable. Changes are stored in this browser only.'}
        </p>
      </div>
    </Modal>
  );
}

export function HowItWorksDialog({ onClose, cutoff, horizon }: { onClose: () => void; cutoff: string; horizon: string }) {
  const steps = [
    ['1 · Activity is recorded', 'Sessions, attendance, packages, reschedules and admin contacts are collected per customer.'],
    ['2 · Features are calculated', 'Attendance rate, recent rate, trend, absence streak, days since visit, package usage, reschedule rate, admin contacts.'],
    ['3 · Eight rules are checked', 'These rules are shown as supporting evidence in the customer detail.'],
    ['4 · The model scores the customer', 'The trained model returns a probability from 0 to 100%.'],
    ['5 · A tier is assigned', 'Below 50% Active · 50–74% Need attention · 75%+ At risk.'],
    ['6 · An admin reviews', 'The queue ranks customers. The admin writes and reviews the follow-up.'],
  ];
  return (
    <Modal title="How it works" subtitle={`Data window ends ${cutoff} · follow-up horizon ${horizon}`} onClose={onClose}>
      <div className="how-steps">
        {steps.map(([title, body]) => <div key={title}><strong>{title}</strong><p>{body}</p></div>)}
      </div>
      <div className="how-caveat">
        <strong>This is a prioritisation tool, not a prediction about a person.</strong>
        <p>The model estimates a follow-up likelihood from synthetic data. It ranks customers for admin attention; it does not decide anything on its own, and it has not been validated on real Gymnasyum customers.</p>
      </div>
    </Modal>
  );
}

export function AddCustomerDialog({ dataset, onClose, onAdd }: {
  dataset: Dataset;
  onClose: () => void;
  onAdd: (customer: Customer) => void;
}) {
  const existingIds = useMemo(
    () => new Set(dataset.customers.map((c) => c.id.toUpperCase())),
    [dataset.customers],
  );
  const coaches = useMemo(
    () => Array.from(new Set(dataset.customers.map((c) => c.coachId))).sort(),
    [dataset.customers],
  );

  const [form, setForm] = useState<NewCustomerInput>(() => ({
    id: nextCustomerId(dataset.customers),
    coachId: coaches[0] ?? 'COACH-001',
    packageType: PACKAGES[0],
    personalTraining: false,
    preferredVisitsPerWeek: 2,
    attendedSessions: 12,
    missedSessions: 4,
    recentAttendancePct: 70,
    daysSinceLastVisit: 2,
    maxConsecutiveAbsences: 1,
    packageUsagePct: 55,
    daysToPackageExpiry: 14,
    renewalCount: 0,
    rescheduleCount: 1,
    adminContactCount: 0,
    noResponseCount: 0,
  }));
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [livePreview, setLivePreview] = useState<ScorePreview | null>(null);
  const [previewError, setPreviewError] = useState('');

  const localPreview = useMemo(
    () => buildCustomer(form, dataset.meta.thresholds),
    [form, dataset.meta.thresholds],
  );

  useEffect(() => {
    if (!dataset.apiConnected || form.noResponseCount > form.adminContactCount) {
      setLivePreview(null);
      setPreviewError('');
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      previewCustomerScoreApi(form)
        .then((res) => {
          if (!cancelled) {
            setLivePreview(res);
            setPreviewError('');
          }
        })
        .catch((reason) => {
          if (!cancelled) {
            setLivePreview(null);
            setPreviewError(extractApiError(reason, 'Live preview unavailable.'));
          }
        });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [dataset.apiConnected, form]);

  const preview = livePreview
    ? {
        risk: livePreview.risk,
        probability: livePreview.probability,
        ruleScore: livePreview.ruleScore,
        attendanceRate: livePreview.derived.attendanceRate,
      }
    : localPreview;

  const setNum = (key: keyof NewCustomerInput, value: string) => {
    const parsed = value === '' ? 0 : Number(value);
    setForm((current) => ({ ...current, [key]: Number.isNaN(parsed) ? 0 : parsed }));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanId = form.id.trim().toUpperCase();
    const cleanCoach = form.coachId.trim().toUpperCase();
    if (!cleanId) {
      setError('Customer ID is required.');
      return;
    }
    if (existingIds.has(cleanId)) {
      setError(`Customer ID "${cleanId}" already exists.`);
      return;
    }
    if (!cleanCoach) {
      setError('Coach ID is required.');
      return;
    }
    if (form.noResponseCount > form.adminContactCount) {
      setError('Unanswered contacts cannot exceed admin contacts.');
      return;
    }

    const payload = { ...form, id: cleanId, coachId: cleanCoach };
    if (!dataset.apiConnected) {
      onAdd(buildCustomer(payload, dataset.meta.thresholds));
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const created = await createCustomerApi(payload);
      onAdd(created);
    } catch (err) {
      setError(extractApiError(err, 'Could not save customer to backend.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal title="Add customer" subtitle="Input customer activity data — risk & signals are calculated automatically" onClose={onClose}>
      <form className="customer-form" onSubmit={handleSubmit}>
        <div className="form-grid">
          <label className="form-field">
            <span>Customer ID</span>
            <input
              required
              value={form.id}
              onChange={(e) => { setError(''); setForm((c) => ({ ...c, id: e.target.value })); }}
              placeholder="CUST-03001"
            />
          </label>
          <label className="form-field">
            <span>Coach ID</span>
            <input
              required
              list="coach-id-options"
              value={form.coachId}
              onChange={(e) => { setError(''); setForm((c) => ({ ...c, coachId: e.target.value })); }}
              placeholder="COACH-001"
            />
            <datalist id="coach-id-options">
              {coaches.map((coach) => <option key={coach} value={coach} />)}
            </datalist>
          </label>
          <label className="form-field">
            <span>Package</span>
            <select value={form.packageType} onChange={(e) => setForm((c) => ({ ...c, packageType: e.target.value }))}>
              {PACKAGES.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label className="form-field">
            <span>Preferred visits / week</span>
            <input type="number" min={1} max={7} value={form.preferredVisitsPerWeek} onChange={(e) => setNum('preferredVisitsPerWeek', e.target.value)} />
          </label>
          <label className="form-field">
            <span>Attended sessions</span>
            <input type="number" min={0} value={form.attendedSessions} onChange={(e) => setNum('attendedSessions', e.target.value)} />
          </label>
          <label className="form-field">
            <span>Missed sessions</span>
            <input type="number" min={0} value={form.missedSessions} onChange={(e) => setNum('missedSessions', e.target.value)} />
          </label>
          <label className="form-field">
            <span>Recent 30d attendance (%)</span>
            <input type="number" min={0} max={100} value={form.recentAttendancePct} onChange={(e) => setNum('recentAttendancePct', e.target.value)} />
          </label>
          <label className="form-field">
            <span>Days since last visit</span>
            <input type="number" min={0} value={form.daysSinceLastVisit} onChange={(e) => setNum('daysSinceLastVisit', e.target.value)} />
          </label>
          <label className="form-field">
            <span>Max consecutive absences</span>
            <input type="number" min={0} value={form.maxConsecutiveAbsences} onChange={(e) => setNum('maxConsecutiveAbsences', e.target.value)} />
          </label>
          <label className="form-field">
            <span>Package usage (%)</span>
            <input type="number" min={0} max={100} value={form.packageUsagePct} onChange={(e) => setNum('packageUsagePct', e.target.value)} />
          </label>
          <label className="form-field">
            <span>Days to package expiry</span>
            <input type="number" min={0} value={form.daysToPackageExpiry} onChange={(e) => setNum('daysToPackageExpiry', e.target.value)} />
          </label>
          <label className="form-field">
            <span>Renewals</span>
            <input type="number" min={0} value={form.renewalCount} onChange={(e) => setNum('renewalCount', e.target.value)} />
          </label>
          <label className="form-field">
            <span>Reschedule count</span>
            <input type="number" min={0} value={form.rescheduleCount} onChange={(e) => setNum('rescheduleCount', e.target.value)} />
          </label>
          <label className="form-field">
            <span>Admin contacts</span>
            <input type="number" min={0} value={form.adminContactCount} onChange={(e) => setNum('adminContactCount', e.target.value)} />
          </label>
          <label className="form-field">
            <span>Unanswered contacts</span>
            <input type="number" min={0} value={form.noResponseCount} onChange={(e) => setNum('noResponseCount', e.target.value)} />
          </label>
          <label className="form-check">
            <input
              type="checkbox"
              checked={form.personalTraining}
              onChange={(e) => setForm((c) => ({ ...c, personalTraining: e.target.checked }))}
            />
            <span>Personal training</span>
          </label>
        </div>

        <div className="form-preview">
          <div>
            <span>Estimated tier</span>
            <RiskBadge risk={preview.risk} />
          </div>
          <div>
            <span>Estimated score</span>
            <b>{pct(preview.probability)}</b>
          </div>
          <div>
            <span>Rules fired</span>
            <b>{preview.ruleScore} / 8</b>
          </div>
          <div>
            <span>Attendance</span>
            <b>{pct(preview.attendanceRate)}</b>
          </div>
        </div>

        {dataset.apiConnected && previewError && (
          <p className="form-note" role="status">
            Live preview unavailable — showing a local estimate. The saved customer will be scored by the server.
          </p>
        )}
        {!dataset.apiConnected && (
          <p className="form-note" role="status">
            Offline — showing a local estimate. The saved customer will use the local fallback.
          </p>
        )}

        {error && <p className="form-error" role="alert">{error}</p>}

        <div className="form-actions">
          <button type="button" className="ghost-button" onClick={onClose} disabled={submitting}>Cancel</button>
          <button type="submit" className="primary-button" disabled={submitting}>
            {submitting ? 'Saving…' : 'Save customer'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

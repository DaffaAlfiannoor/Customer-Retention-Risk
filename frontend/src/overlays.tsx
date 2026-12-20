import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarClock, Check, MessageSquareText, Search } from 'lucide-react';
import type { Customer, Dataset, NewCustomerInput, ScorePreview } from './data';
import {
  buildCustomer,
  createCustomerApi,
  extractApiError,
  nextCustomerId,
  PACKAGES,
  pct,
  previewCustomerScoreApi,
} from './data';
import type { Lang } from './i18n';
import { COPY, packageLabel } from './i18n';
import { Modal, RiskBadge } from './components';

type Notice = { key: string; icon: React.ReactNode; title: string; detail: string; customers: Customer[] };

/** Notifications are derived from the dataset, not stored — nothing is invented. */
export function buildNotices(dataset: Dataset, reviewed: Record<string, boolean>, lang: Lang = 'en'): Notice[] {
  const customers = dataset.customers;
  const atRisk = customers.filter((c) => c.risk === 'At risk');
  const expiring = atRisk.filter((c) => c.daysToPackageExpiry <= 7);
  const noResponse = customers.filter((c) => c.noResponseCount >= 2);
  const unreviewed = customers.filter((c) => c.risk !== 'Active' && !reviewed[c.id]);

  const items: Notice[] = [
    {
      key: 'at-risk',
      icon: <AlertTriangle size={15} />,
      title: lang === 'id' ? `${atRisk.length} pelanggan Berisiko` : `${atRisk.length} customers are At risk`,
      detail: lang === 'id' ? 'Enam atau lebih dari delapan sinyal prioritas aktif.' : 'Six or more of the eight priority signals fired.',
      customers: atRisk,
    },
    {
      key: 'expiring',
      icon: <CalendarClock size={15} />,
      title: lang === 'id' ? `${expiring.length} paket berisiko berakhir ≤ 7 hari` : `${expiring.length} at-risk packages end within 7 days`,
      detail: lang === 'id' ? 'Masa berlaku paket hampir habis dengan pemakaian rendah.' : 'Package expiry plus low usage is the strongest combination.',
      customers: expiring,
    },
    {
      key: 'no-response',
      icon: <MessageSquareText size={15} />,
      title: lang === 'id' ? `${noResponse.length} pelanggan punya 2+ kontak tak terjawab` : `${noResponse.length} customers have 2+ unanswered contacts`,
      detail: lang === 'id' ? 'Admin sudah menghubungi berulang kali tanpa respons.' : 'Admin reached out repeatedly without a response.',
      customers: noResponse,
    },
  ];

  if (unreviewed.length > 0) {
    items.push({
      key: 'unreviewed',
      icon: <Check size={15} />,
      title: lang === 'id' ? `${unreviewed.length} tindak lanjut belum ditinjau` : `${unreviewed.length} follow-ups still need a review`,
      detail: lang === 'id' ? 'Belum ditandai sebagai sudah ditinjau.' : 'No follow-up has been marked reviewed yet.',
      customers: unreviewed,
    });
  }

  return items.filter((item) => item.customers.length > 0);
}

export function NotificationsPanel({ notices, onClose, onSelect, onOpenFollowUp, lang }: {
  notices: Notice[]; onClose: () => void; onSelect: (c: Customer) => void; onOpenFollowUp: () => void; lang: Lang;
}) {
  const t = COPY[lang].overlays;
  return (
    <div className="notif-popover panel" role="dialog" aria-label={t.notificationsTitle}>
      <div className="modal-head">
        <div><h2>{t.notificationsTitle}</h2><p>{t.notificationsSub}</p></div>
        <button className="icon-button" onClick={onClose} aria-label="Close"><span className="close-x">×</span></button>
      </div>
      <div className="notif-list">
        {notices.length > 0
          ? notices.map((notice) => (
              <button className="notif-row" key={notice.key} onClick={() => notice.customers[0] && onSelect(notice.customers[0])}>
                <span className="notif-icon">{notice.icon}</span>
                <div><strong>{notice.title}</strong><p>{notice.detail}</p></div>
              </button>
            ))
          : <p className="empty-note">{t.allReviewed}</p>}
      </div>
      <button className="notif-footer" onClick={onOpenFollowUp}>{t.openFollowUps}</button>
    </div>
  );
}

export function SearchDialog({ dataset, onClose, onSelect, lang }: {
  dataset: Dataset; onClose: () => void; onSelect: (c: Customer) => void; lang: Lang;
}) {
  const [query, setQuery] = useState('');
  const t = COPY[lang].overlays;
  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return dataset.customers.slice().sort((a, b) => b.probability - a.probability).slice(0, 6);
    return dataset.customers
      .filter((c) => c.id.toLowerCase().includes(needle) || c.coachId.toLowerCase().includes(needle) || (c.name ?? '').toLowerCase().includes(needle))
      .sort((a, b) => b.probability - a.probability).slice(0, 8);
  }, [dataset.customers, query]);

  return (
    <Modal title={t.searchTitle} subtitle={t.searchSub} onClose={onClose}>
      <label className="search-box modal-search">
        <Search size={15} />
        <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="CUST-00123 or COACH-007" />
      </label>
      <div className="search-results">
        {results.map((c) => (
          <button className="search-row" key={c.id} onClick={() => onSelect(c)}>
            <div className="avatar" style={{ background: c.risk === 'At risk' ? 'var(--coral)' : c.risk === 'Need attention' ? 'var(--lime)' : 'var(--subtle)' }}>{c.id.slice(-3)}</div>
            <div className="search-main"><strong>{c.name?.trim() || c.id}</strong><span>{c.id} · {packageLabel(c.packageType, lang)} · {c.coachId} · {pct(c.attendanceRate)}</span></div>
            <RiskBadge risk={c.risk} lang={lang} />
            <span className="score-chip">{pct(c.probability)}</span>
          </button>
        ))}
        {results.length === 0 && <p className="empty-note">{t.searchEmpty(query)}</p>}
      </div>
    </Modal>
  );
}

export function SettingsDialog({ onClose, summary, lang }: {
  onClose: () => void;
  summary: { total: number; drafts: number; reviewed: number };
  lang: Lang;
}) {
  const t = COPY[lang].overlays;
  return (
    <Modal title={t.settingsTitle} subtitle={t.settingsSub} onClose={onClose}>
      <div className="settings-section">
        <h3>{t.currentSession}</h3>
        <div className="fact-grid">
          <div><span>{t.customersLoaded}</span><b>{summary.total.toLocaleString()}</b></div>
          <div><span>{t.draftsCreated}</span><b>{summary.drafts}</b></div>
          <div><span>{t.markedReviewed}</span><b>{summary.reviewed}</b></div>
        </div>
      </div>
      <div className="settings-section">
        <h3>{t.dataSource}</h3>
        <p className="settings-note">
          {t.dataSourceNote}{' '}
          <code>python data_science/scripts/export_frontend_data.py</code>.
        </p>
      </div>
    </Modal>
  );
}

export function HowItWorksDialog({ onClose, cutoff, horizon, lang }: { onClose: () => void; cutoff: string; horizon: string; lang: Lang }) {
  const t = COPY[lang].overlays;
  const steps = lang === 'id'
    ? [
        ['1 · Aktivitas dicatat', 'Sesi, kehadiran, paket, jadwal ulang, dan kontak admin dikumpulkan per pelanggan.'],
        ['2 · Fitur dihitung', 'Tingkat kehadiran, kehadiran 30 hari terakhir, tren, absen berurutan, pemakaian paket, dan kontak admin.'],
        ['3 · Delapan aturan diperiksa', 'Aturan ini ditampilkan sebagai bukti pendukung di detail pelanggan.'],
        ['4 · Model memberi skor', 'Model Random Forest menghitung probabilitas dari 0 hingga 100%.'],
        ['5 · Tingkat risiko ditentukan', 'Di bawah 50% Aktif · 50–74% Perlu perhatian · 75%+ Berisiko.'],
        ['6 · Admin meninjau', 'Antrean mengurutkan pelanggan. Admin menulis dan meninjau tindak lanjut.'],
      ]
    : [
        ['1 · Activity is recorded', 'Sessions, attendance, packages, reschedules and admin contacts are collected per customer.'],
        ['2 · Features are calculated', 'Attendance rate, recent rate, trend, absence streak, package usage, reschedule rate, admin contacts.'],
        ['3 · Eight rules are checked', 'These rules are shown as supporting evidence in the customer detail.'],
        ['4 · The model scores the customer', 'A Random Forest returns a probability from 0 to 100%.'],
        ['5 · A tier is assigned', 'Below 50% Active · 50–74% Need attention · 75%+ At risk.'],
        ['6 · An admin reviews', 'The queue ranks customers. The admin writes and reviews the follow-up.'],
      ];
  return (
    <Modal title={t.howTitle} subtitle={t.howSub(cutoff, horizon)} onClose={onClose}>
      <div className="how-steps">
        {steps.map(([title, body]) => <div key={title}><strong>{title}</strong><p>{body}</p></div>)}
      </div>
      <div className="how-caveat">
        <strong>{t.howCaveatTitle}</strong>
        <p>{t.howCaveatBody}</p>
      </div>
    </Modal>
  );
}

export function AddCustomerDialog({ dataset, onClose, onAdd, lang = 'en' }: {
  dataset: Dataset;
  onClose: () => void;
  onAdd: (customer: Customer) => void;
  lang?: Lang;
}) {
  const t = COPY[lang].overlays;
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
    name: '',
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

  const localPreview = useMemo(
    () => buildCustomer(form, dataset.meta.thresholds),
    [form, dataset.meta.thresholds],
  );

  useEffect(() => {
    if (!dataset.apiConnected || form.noResponseCount > form.adminContactCount) {
      setLivePreview(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      previewCustomerScoreApi(form)
        .then((res) => { if (!cancelled) setLivePreview(res); })
        .catch(() => { if (!cancelled) setLivePreview(null); });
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
    <Modal title={t.addTitle} subtitle={t.addSub} onClose={onClose}>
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
            <span>Name</span>
            <input
              value={form.name}
              maxLength={80}
              onChange={(e) => setForm((c) => ({ ...c, name: e.target.value }))}
              placeholder="Reza Ferdiansyah"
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
            <span>{lang === 'id' ? 'Estimasi tingkat' : 'Estimated tier'}</span>
            <RiskBadge risk={preview.risk} lang={lang} />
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

        {error && <p className="form-error" role="alert">{error}</p>}

        <div className="form-actions">
          <button type="button" className="ghost-button" onClick={onClose} disabled={submitting}>{t.cancel}</button>
          <button type="submit" className="primary-button" disabled={submitting}>
            {submitting ? t.saving : t.saveCustomer}
          </button>
        </div>
      </form>
    </Modal>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import {
  Activity, ArrowUpRight, Bell, CalendarDays, ChevronRight, CircleHelp, ClipboardList,
  Dumbbell, HeartPulse, LayoutDashboard, Menu, MessageSquareText, MoreHorizontal, Search,
  Settings, Sparkles, Users, X, Zap,
} from 'lucide-react';
import type { Customer, Dataset, Risk, Signal } from './data';
import { draftFor, pct, RISKS, weeklyRate } from './data';

export type Page = 'Overview' | 'Customers' | 'Follow-ups' | 'Activity';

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
        <button className="icon-button" onClick={onSearch} title="Search customers" aria-label="Search customers"><Search size={18} /></button>
        <button className={notificationsOpen ? 'icon-button notification active' : 'icon-button notification'} onClick={onNotifications} title="Notifications" aria-label="Notifications" aria-expanded={notificationsOpen} aria-haspopup="dialog">
          <Bell size={18} />{notificationCount > 0 && <i />}
        </button>
        <button className="avatar" onClick={onSettings} title="Settings" aria-label="Settings">AN</button>
      </div>
    </header>
  );
}

export function Modal({ title, subtitle, onClose, children }: {
  title: string; subtitle?: string; onClose: () => void; children: React.ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="modal-dialog"
      aria-label={title}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className="modal panel">
        <div className="modal-head">
          <div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
          <button className="icon-button" onClick={onClose} aria-label="Close"><X size={17} /></button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </dialog>
  );
}

export function PageHeading({ eyebrow, title, lede, action }: { eyebrow: string; title: string; lede: string; action?: React.ReactNode }) {
  return (
    <section className="page-heading">
      <div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p className="lede">{lede}</p></div>
      {action}
    </section>
  );
}

export function RiskBadge({ risk }: { risk: Risk }) {
  return <span className={`risk risk-${risk.toLowerCase().replace(' ', '-')}`}><span className="risk-dot" />{risk}</span>;
}

export function MiniTrend({ points }: { points: number[] }) {
  const max = Math.max(...points, 0.01), min = Math.min(...points, 0);
  const coords = points.map((p, i) => `${(i / Math.max(points.length - 1, 1)) * 100},${38 - ((p - min) / (max - min || 1)) * 28}`).join(' ');
  return (
    <svg className="trend" viewBox="0 0 100 42" preserveAspectRatio="none">
      <polyline points={coords} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function LineChart({ labels, series }: { labels: string[]; series: { values: number[]; color: string; dashed?: boolean }[] }) {
  const width = 500, height = 137;
  const point = (value: number, i: number) => `${(i / Math.max(labels.length - 1, 1)) * width},${height - (Math.min(Math.max(value, 0), 100) / 100) * height}`;
  return (
    <div className="chart-area">
      <div className="chart-y"><span>100%</span><span>75%</span><span>50%</span><span>25%</span><span>0%</span></div>
      <div className="chart">
        <div className="grid-lines"><i /><i /><i /><i /><i /></div>
        <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
          {series.map((line, s) => (
            <polyline
              key={s} points={line.values.map(point).join(' ')} fill="none" stroke={line.color}
              strokeWidth={s === 0 ? 3 : 2.5} strokeDasharray={line.dashed ? '5 6' : undefined}
              strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        <div className="chart-x">{labels.map((label) => <span key={label}>{label}</span>)}</div>
      </div>
    </div>
  );
}

export function StatTile({ label, value, note, tone, progress, icon, action }: {
  label: string; value: string; note: React.ReactNode; tone?: 'dark' | 'lavender' | 'plain';
  progress?: { width: number; lime?: boolean }; icon?: React.ReactNode; action?: React.ReactNode;
}) {
  const className = tone === 'dark' ? 'metric metric-dark' : tone === 'lavender' ? 'metric lavender' : 'metric';
  return (
    <div className={className}>
      <div className="metric-top"><span>{label}</span>{icon}</div>
      <strong>{value}</strong>
      <small>{note}</small>
      {progress && <div className="metric-progress"><i className={progress.lime ? 'lime' : undefined} style={{ width: `${progress.width}%` }} /></div>}
      {action}
    </div>
  );
}

export function BarList({ title, subtitle, rows }: { title: string; subtitle?: string; rows: { label: string; value: number; detail?: string }[] }) {
  const max = Math.max(...rows.map((row) => row.value), 1);
  return (
    <div className="panel bar-panel">
      <div className="panel-header"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div></div>
      <div className="bar-list">
        {rows.map((row) => (
          <div className="bar-row" key={row.label}>
            <div className="bar-label"><span>{row.label}</span><b>{row.detail ?? row.value}</b></div>
            <div className="bar-track"><i style={{ width: `${(row.value / max) * 100}%` }} /></div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Queue({ customers, riskFilter, onRiskFilter, onSelect, selectedId, limit, title = 'Attention queue', subtitle = 'Customers worth a closer look' }: {
  customers: Customer[]; riskFilter: 'All' | Risk; onRiskFilter: (r: 'All' | Risk) => void;
  onSelect: (c: Customer) => void; selectedId?: string; limit?: number; title?: string; subtitle?: string;
}) {
  const counts = RISKS.filter((risk) => customers.some((c) => c.risk === risk)).map((risk) => [risk, customers.filter((c) => c.risk === risk).length] as const);
  const shown = customers.filter((c) => riskFilter === 'All' || c.risk === riskFilter);
  return (
    <div className="queue-panel panel">
      <div className="panel-header">
        <div><h2>{title}</h2><p>{subtitle}</p></div>
        <span className="queue-total">{customers.length} in queue</span>
      </div>
      <div className="filter-row">
        <button className={riskFilter === 'All' ? 'filter active' : 'filter'} onClick={() => onRiskFilter('All')}>All <b>{customers.length}</b></button>
        {counts.map(([risk, count]) => (
          <button key={risk} className={riskFilter === risk ? 'filter active' : 'filter'} onClick={() => onRiskFilter(risk)}>{risk} <b>{count}</b></button>
        ))}
      </div>
      <div className="customer-list">
        {shown.slice(0, limit).map((c) => (
          <button className={`customer-row ${selectedId === c.id ? 'selected' : ''}`} key={c.id} onClick={() => onSelect(c)}>
            <div className="avatar" style={{ background: c.risk === 'At risk' ? 'var(--coral)' : c.risk === 'Need attention' ? 'var(--lime)' : 'var(--subtle)' }}>
              {c.id.slice(-3)}
            </div>
            <div className="customer-main">
              <strong>{c.id}</strong>
              <span>{c.packageType} · {c.coachId}</span>
            </div>
            <div className="customer-signal">
              <RiskBadge risk={c.risk} />
              <small>{c.signals.length ? c.signals[0].label : 'No rule signals raised'}</small>
            </div>
            <span className="score-chip">{pct(c.probability)}</span>
            <MiniTrend points={weeklyRate(c)} />
            <ChevronRight size={17} className="chevron" />
          </button>
        ))}
        {shown.length === 0 && <p className="empty-note">No customers in this segment.</p>}
      </div>
    </div>
  );
}

const SIGNAL_ICONS = [Activity, CalendarDays, ClipboardList, Zap];
const SIGNAL_TONES = ['coral', 'yellow', 'blue', 'coral'];

function SignalRow({ signal, index }: { signal: Signal; index: number }) {
  const Icon = SIGNAL_ICONS[index % SIGNAL_ICONS.length];
  const tone = SIGNAL_TONES[index % SIGNAL_TONES.length];
  const isRatio = signal.key.includes('attendance') || signal.key.includes('usage') || signal.key.includes('reschedule');
  const isTrend = signal.key === 'negative_trend';
  const value = isRatio ? pct(signal.value) : isTrend ? signal.value.toFixed(2) : signal.value;
  return (
    <div>
      <span className={`evidence-icon ${tone}`}><Icon size={16} /></span>
      <div><strong>{signal.label}</strong><p>Current value: {value}</p></div>
    </div>
  );
}

export function CustomerDetail({ customer, draft, onDraft, reviewed, onReviewed, onOpenFollowUp }: {
  customer: Customer; draft: string; onDraft: (id: string, text: string) => void;
  reviewed: boolean; onReviewed: (id: string, value: boolean) => void; onOpenFollowUp: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');
  const copyDraft = async () => {
    if (!draft) return;
    try {
      if (!navigator.clipboard) throw new Error('Clipboard is not available.');
      await navigator.clipboard.writeText(draft);
      setCopyState('copied');
      setTimeout(() => setCopyState('idle'), 1600);
    } catch {
      setCopyState('error');
    }
    setMenuOpen(false);
  };
  return (
    <section className="detail-panel panel">
      <div className="detail-header">
        <div className="detail-person">
          <div className="avatar avatar-large" style={{ background: customer.risk === 'At risk' ? 'var(--coral)' : customer.risk === 'Need attention' ? 'var(--lime)' : 'var(--subtle)' }}>
            {customer.id.slice(-3)}
          </div>
          <div>
            <div className="detail-title"><h2>{customer.id}</h2><RiskBadge risk={customer.risk} /></div>
            <p>{customer.packageType} package · coach {customer.coachId} · model score {pct(customer.probability)}</p>
          </div>
        </div>
        <div className="detail-actions">
          <div className="menu-wrap">
            <button className="icon-button" onClick={() => setMenuOpen(!menuOpen)} aria-label="More actions" aria-expanded={menuOpen}>
              <MoreHorizontal size={18} />
            </button>
            {menuOpen && (
              <div className="mini-menu panel">
                <button onClick={copyDraft} disabled={!draft}>Copy draft</button>
                <button onClick={() => { onReviewed(customer.id, !reviewed); setMenuOpen(false); }} disabled={!draft}>
                  {reviewed ? 'Mark unreviewed' : 'Mark reviewed'}
                </button>
                <button onClick={() => { onOpenFollowUp(); setMenuOpen(false); }}>Open in Follow-ups</button>
              </div>
            )}
          </div>
          <button className="primary-button" onClick={() => {
            if (draft && !window.confirm('Replace the current follow-up draft?')) return;
            onDraft(customer.id, draftFor(customer));
          }}><Sparkles size={16} /> {draft ? 'Regenerate follow-up' : 'Generate follow-up'}</button>
        </div>
      </div>
      <div className="detail-grid">
        <div className="evidence">
          <h3>Why this signal?</h3>
          <p className="muted">Supporting evidence from the 8 priority rules, plus the model score. It is a prioritisation cue, not a final diagnosis.</p>
          <div className="model-score">
            <div><span>Model follow-up likelihood</span><b>{pct(customer.probability)}</b></div>
            <div className="meter"><i style={{ width: `${Math.round(customer.probability * 100)}%` }} /></div>
            <small>{customer.ruleScore} of 8 rules also fired</small>
          </div>
          <div className="evidence-items">
            {customer.signals.length > 0
              ? customer.signals.map((signal, index) => <SignalRow key={signal.key} signal={signal} index={index} />)
              : <p className="empty-note">No signal fired — this customer looks steady.</p>}
          </div>
          <div className="fact-grid">
            <div><span>Attendance</span><b>{pct(customer.attendanceRate)}</b></div>
            <div><span>Last 30 days</span><b>{pct(customer.recentAttendanceRate)}</b></div>
            <div><span>Last visit</span><b>{customer.daysSinceLastVisit}d ago</b></div>
            <div><span>Package used</span><b>{pct(customer.packageUsageRatio)}</b></div>
            <div><span>Expires in</span><b>{customer.daysToPackageExpiry}d</b></div>
            <div><span>Reschedules</span><b>{customer.rescheduleCount}</b></div>
          </div>
        </div>
        <div className="draft">
          <div className="draft-heading">
            <h3>Suggested follow-up</h3>
            <span><Sparkles size={13} /> {reviewed ? 'Reviewed' : 'Template draft'}</span>
          </div>
          {draft
            ? <textarea value={draft} onChange={(event) => onDraft(customer.id, event.target.value)} aria-label="Follow-up draft" />
            : (
              <div className="draft-placeholder">
                <Sparkles size={20} />
                <p>Generate a message from this<br />customer's own activity data.</p>
                <button className="secondary-button" onClick={() => onDraft(customer.id, draftFor(customer))}>Create draft</button>
              </div>
            )}
          {draft && (
            <div className="draft-actions">
              <button className="secondary-button" onClick={copyDraft}>
                {copyState === 'copied' ? 'Copied' : copyState === 'error' ? 'Copy failed' : 'Copy'}
              </button>
              <button className="secondary-button" onClick={() => onReviewed(customer.id, !reviewed)}>
                {reviewed ? 'Mark unreviewed' : 'Mark reviewed'}
              </button>
              <button className="text-link" onClick={onOpenFollowUp}>Open in Follow-ups <ArrowUpRight size={13} /></button>
            </div>
          )}
          <small>Template filled from this customer's data — not AI-generated. Review before sending.</small>
        </div>
      </div>
    </section>
  );
}

export function EmptyState({ message }: { message: string }) {
  return <div className="panel empty-state"><HeartPulse size={22} /><p>{message}</p></div>;
}

export function datasetTotals(dataset: Dataset) {
  const customers = dataset.customers;
  return {
    total: customers.length,
    atRisk: customers.filter((c) => c.risk === 'At risk').length,
    needAttention: customers.filter((c) => c.risk === 'Need attention').length,
    active: customers.filter((c) => c.risk === 'Active').length,
  };
}

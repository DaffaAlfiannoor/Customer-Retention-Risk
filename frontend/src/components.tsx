import React, { useState } from 'react';
import {
  Activity, ArrowUpRight, Bell, CalendarDays, ChevronRight, CircleHelp, ClipboardList,
  Dumbbell, HeartPulse, LayoutDashboard, LogOut, Menu, MessageSquareText, Moon, MoreHorizontal, Search,
  Settings, Sparkles, Sun, Users, X, Zap,
} from 'lucide-react';
import type { Customer, Dataset, Risk, Signal } from './data';
import { draftFor, pct, RISKS, weeklyRate } from './data';
import type { Lang } from './i18n';
import { COPY, packageLabel, riskLabel } from './i18n';

export type Page = 'Overview' | 'Customers' | 'Follow-ups' | 'Activity';

export function Sidebar({ page, onNavigate, followUpCount, onHowItWorks, onSettings, username, onLogout, mobileOpen, onCloseMobile, lang }: {
  page: Page; onNavigate: (p: Page) => void; followUpCount: number;
  onHowItWorks: () => void; onSettings: () => void; username: string; onLogout: () => void;
  mobileOpen: boolean; onCloseMobile: () => void; lang: Lang;
}) {
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const t = COPY[lang].nav;
  const items: [Page, typeof LayoutDashboard][] = [
    ['Overview', LayoutDashboard], ['Customers', Users], ['Follow-ups', MessageSquareText], ['Activity', Activity],
  ];
  const handleNav = (target: Page) => {
    onNavigate(target);
    onCloseMobile();
  };
  return (
    <>
      {mobileOpen && <div className="sidebar-backdrop" onClick={onCloseMobile} aria-hidden="true" />}
      <aside className={mobileOpen ? 'sidebar open' : 'sidebar'}>
        <div className="sidebar-top">
          <div className="brand"><div className="brand-mark"><Dumbbell size={19} /></div><span>gymnasyum<span className="brand-dot">.</span></span></div>
          <button className="sidebar-close" onClick={onCloseMobile} aria-label="Close navigation"><X size={18} /></button>
        </div>
        <div className="studio-label">STUDIO PULSE</div>
        <nav>
          {items.map(([label, Icon]) => (
            <button key={label} className={page === label ? 'nav-item active' : 'nav-item'} aria-current={page === label ? 'page' : undefined} onClick={() => handleNav(label)}>
              <Icon size={18} /><span>{t[label]}</span>
              {label === 'Follow-ups' && followUpCount > 0 && <em>{followUpCount}</em>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="nav-item" onClick={() => { onHowItWorks(); onCloseMobile(); }}><CircleHelp size={18} /><span>{t.howItWorks}</span></button>
          <div className="user-wrap">
            {userMenuOpen && (
              <div className="user-menu panel" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setUserMenuOpen(false);
                    onCloseMobile();
                    onLogout();
                  }}
                >
                  <LogOut size={14} />
                  <span>{t.logout}</span>
                </button>
              </div>
            )}
            <div className="user">
              <div className="avatar avatar-small">{username.slice(0, 2).toUpperCase()}</div>
              <div><strong>{username}</strong><small>{t.role}</small></div>
              <button
                type="button"
                className="user-more"
                onClick={() => setUserMenuOpen((open) => !open)}
                aria-label="User menu"
                aria-expanded={userMenuOpen}
              >
                <MoreHorizontal size={20} />
              </button>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}

export function Topbar({
  onOpenMenu, onSearch, onNotifications, notificationCount, notificationsOpen,
  lang, onLangChange, isDark, onToggleTheme,
}: {
  onOpenMenu: () => void; onSearch: () => void; onNotifications: () => void;
  notificationCount: number; notificationsOpen: boolean;
  lang: Lang; onLangChange: (next: Lang) => void; isDark: boolean; onToggleTheme: () => void;
}) {
  const [langOpen, setLangOpen] = useState(false);
  const t = COPY[lang].topbar;
  return (
    <header className="topbar">
      <div className="mobile-brand">
        <button className="icon-button mobile-menu-btn" onClick={onOpenMenu} aria-label="Open navigation"><Menu size={20} /></button>
        <div className="brand-mark"><Dumbbell size={17} /></div><b>gymnasyum<span className="brand-dot">.</span></b>
      </div>
      <div className="topbar-actions">
        <button className="icon-button" onClick={onSearch} title={t.search} aria-label={t.search}><Search size={18} /></button>
        <button
          className={notificationsOpen ? 'icon-button notification active' : 'icon-button notification'}
          onClick={onNotifications} title={t.notifications} aria-label={t.notifications}
        >
          <Bell size={18} />{notificationCount > 0 && <i />}
        </button>
        <div className="lang-wrap">
          <button
            type="button"
            className="lang-button"
            onClick={() => setLangOpen((open) => !open)}
            title={t.language}
            aria-expanded={langOpen}
          >
            {lang.toUpperCase()}
          </button>
          {langOpen && (
            <div className="lang-menu panel" role="menu">
              <button
                type="button"
                className={lang === 'id' ? 'active' : undefined}
                onClick={() => { onLangChange('id'); setLangOpen(false); }}
              >
                <strong>ID</strong><span>Bahasa Indonesia</span>
              </button>
              <button
                type="button"
                className={lang === 'en' ? 'active' : undefined}
                onClick={() => { onLangChange('en'); setLangOpen(false); }}
              >
                <strong>EN</strong><span>English</span>
              </button>
            </div>
          )}
        </div>
        <button
          type="button"
          className="icon-button theme-toggle"
          onClick={onToggleTheme}
          title={isDark ? t.switchToLight : t.switchToDark}
          aria-label={isDark ? t.switchToLight : t.switchToDark}
        >
          {isDark ? <Sun size={18} /> : <Moon size={18} />}
        </button>
      </div>
    </header>
  );
}

export function Modal({ title, subtitle, onClose, children }: {
  title: string; subtitle?: string; onClose: () => void; children: React.ReactNode;
}) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal panel" role="dialog" aria-modal="true" aria-label={title} onClick={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
          <button className="icon-button" onClick={onClose} aria-label="Close"><X size={17} /></button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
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

export function RiskBadge({ risk, lang = 'en' }: { risk: Risk; lang?: Lang }) {
  return <span className={`risk risk-${risk.toLowerCase().replace(' ', '-')}`}><span className="risk-dot" />{riskLabel(risk, lang)}</span>;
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

export function Queue({ customers, riskFilter, onRiskFilter, onSelect, selectedId, limit, lang = 'en' }: {
  customers: Customer[]; riskFilter: 'All' | Risk; onRiskFilter: (r: 'All' | Risk) => void;
  onSelect: (c: Customer) => void; selectedId?: string; limit?: number; lang?: Lang;
}) {
  const t = COPY[lang].queue;
  const counts = RISKS.filter((risk) => customers.some((c) => c.risk === risk)).map((risk) => [risk, customers.filter((c) => c.risk === risk).length] as const);
  const shown = customers.filter((c) => riskFilter === 'All' || c.risk === riskFilter);
  return (
    <div className="queue-panel panel">
      <div className="panel-header">
        <div><h2>{t.title}</h2><p>{t.subtitle}</p></div>
        <span className="queue-total">{t.inQueue(customers.length)}</span>
      </div>
      <div className="filter-row">
        <button className={riskFilter === 'All' ? 'filter active' : 'filter'} onClick={() => onRiskFilter('All')}>{t.all} <b>{customers.length}</b></button>
        {counts.map(([risk, count]) => (
          <button key={risk} className={riskFilter === risk ? 'filter active' : 'filter'} onClick={() => onRiskFilter(risk)}>{riskLabel(risk, lang)} <b>{count}</b></button>
        ))}
      </div>
      <div className="customer-list">
        {shown.slice(0, limit).map((c) => (
          <button className={`customer-row ${selectedId === c.id ? 'selected' : ''}`} key={c.id} onClick={() => onSelect(c)}>
            <div className="avatar" style={{ background: c.risk === 'At risk' ? 'var(--coral)' : c.risk === 'Need attention' ? 'var(--lime)' : 'var(--subtle)' }}>
              {c.id.slice(-3)}
            </div>
            <div className="customer-main">
              <strong>{c.name?.trim() || c.id}</strong>
              <span>{c.name?.trim() ? `${c.id} · ` : ''}{packageLabel(c.packageType, lang)} · {c.coachId}</span>
            </div>
            <div className="customer-signal">
              <RiskBadge risk={c.risk} lang={lang} />
              <small>{c.signals.length ? c.signals[0].label : t.noSignals}</small>
            </div>
            <span className="score-chip">{pct(c.probability)}</span>
            <MiniTrend points={weeklyRate(c)} />
            <ChevronRight size={17} className="chevron" />
          </button>
        ))}
        {shown.length === 0 && <p className="empty-note">{t.empty}</p>}
      </div>
    </div>
  );
}

const SIGNAL_ICONS = [Activity, CalendarDays, ClipboardList, Zap];
const SIGNAL_TONES = ['coral', 'yellow', 'blue', 'coral'];

function SignalRow({ signal, index, valueLabel }: { signal: Signal; index: number; valueLabel: string }) {
  const Icon = SIGNAL_ICONS[index % SIGNAL_ICONS.length];
  const tone = SIGNAL_TONES[index % SIGNAL_TONES.length];
  const isRatio = signal.key.includes('attendance') || signal.key.includes('usage') || signal.key.includes('reschedule');
  const isTrend = signal.key === 'negative_trend';
  const value = isRatio ? pct(signal.value) : isTrend ? signal.value.toFixed(2) : signal.value;
  return (
    <div>
      <span className={`evidence-icon ${tone}`}><Icon size={16} /></span>
      <div><strong>{signal.label}</strong><p>{valueLabel}: {value}</p></div>
    </div>
  );
}

export function CustomerDetail({ customer, draft, onDraft, reviewed, onReviewed, onOpenFollowUp, onRename, lang = 'en' }: {
  customer: Customer; draft: string; onDraft: (id: string, text: string) => void;
  reviewed: boolean; onReviewed: (id: string, value: boolean) => void; onOpenFollowUp: () => void;
  onRename?: (id: string, name: string) => void; lang?: Lang;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(customer.name ?? '');
  const t = COPY[lang].detail;
  const saveName = () => {
    const clean = nameDraft.trim();
    onRename?.(customer.id, clean);
    setEditingName(false);
  };
  const copyDraft = () => {
    if (draft) navigator.clipboard?.writeText(draft);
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
            <div className="detail-title">
              {editingName ? (
                <>
                  <input
                    className="name-input"
                    autoFocus
                    value={nameDraft}
                    maxLength={80}
                    onChange={(event) => setNameDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') saveName();
                      if (event.key === 'Escape') setEditingName(false);
                    }}
                  />
                  <button className="text-link" onClick={saveName}>{t.saveName}</button>
                </>
              ) : (
                <>
                  <h2>{customer.name?.trim() || customer.id}</h2>
                  {customer.name?.trim() ? <span className="muted">{customer.id}</span> : null}
                  {onRename && (
                    <button className="text-link" onClick={() => { setNameDraft(customer.name ?? ''); setEditingName(true); }}>
                      {t.editName}
                    </button>
                  )}
                </>
              )}
              <RiskBadge risk={customer.risk} lang={lang} />
            </div>
            <p>{packageLabel(customer.packageType, lang)} {t.packageLabel} · {t.coachLabel} {customer.coachId} · {t.modelScore} {pct(customer.probability)}</p>
          </div>
        </div>
        <div className="detail-actions">
          <div className="menu-wrap">
            <button className="icon-button" onClick={() => setMenuOpen(!menuOpen)} aria-label="More actions" aria-expanded={menuOpen}>
              <MoreHorizontal size={18} />
            </button>
            {menuOpen && (
              <div className="mini-menu panel">
                <button onClick={copyDraft} disabled={!draft}>{t.copyDraft}</button>
                <button onClick={() => { onReviewed(customer.id, !reviewed); setMenuOpen(false); }} disabled={!draft}>
                  {reviewed ? t.markUnreviewed : t.markReviewed}
                </button>
                <button onClick={() => { onOpenFollowUp(); setMenuOpen(false); }}>{t.openInFollowups}</button>
              </div>
            )}
          </div>
          <button className="primary-button" onClick={() => onDraft(customer.id, draftFor(customer))}><Sparkles size={16} /> {t.generateFollowUp}</button>
        </div>
      </div>
      <div className="detail-grid">
        <div className="evidence">
          <h3>{t.whyTitle}</h3>
          <p className="muted">{t.whyDesc}</p>
          <div className="model-score">
            <div><span>{t.likelihood}</span><b>{pct(customer.probability)}</b></div>
            <div className="meter"><i style={{ width: `${Math.round(customer.probability * 100)}%` }} /></div>
            <small>{t.rulesFired(customer.ruleScore)}</small>
          </div>
          <div className="evidence-items">
            {customer.signals.length > 0
              ? customer.signals.map((signal, index) => <SignalRow key={signal.key} signal={signal} index={index} valueLabel={t.currentValue} />)
              : <p className="empty-note">{t.noSignal}</p>}
          </div>
          <div className="fact-grid">
            <div><span>{t.attendance}</span><b>{pct(customer.attendanceRate)}</b></div>
            <div><span>{t.last30d}</span><b>{pct(customer.recentAttendanceRate)}</b></div>
            <div><span>{t.lastVisit}</span><b>{customer.daysSinceLastVisit}d {t.ago}</b></div>
            <div><span>{t.packageUsed}</span><b>{pct(customer.packageUsageRatio)}</b></div>
            <div><span>{t.expiresIn}</span><b>{customer.daysToPackageExpiry}d</b></div>
            <div><span>{t.reschedules}</span><b>{customer.rescheduleCount}</b></div>
          </div>
        </div>
        <div className="draft">
          <div className="draft-heading">
            <h3>{t.suggestedTitle}</h3>
            <span><Sparkles size={13} /> {reviewed ? t.reviewed : t.templateDraft}</span>
          </div>
          {draft
            ? <textarea value={draft} onChange={(event) => onDraft(customer.id, event.target.value)} />
            : (
              <div className="draft-placeholder">
                <Sparkles size={20} />
                <p>{t.placeholder}</p>
                <button className="secondary-button" onClick={() => onDraft(customer.id, draftFor(customer))}>{t.createDraft}</button>
              </div>
            )}
          {draft && (
            <div className="draft-actions">
              <button className="secondary-button" onClick={() => navigator.clipboard?.writeText(draft)}>{t.copy}</button>
              <button className="secondary-button" onClick={() => onReviewed(customer.id, !reviewed)}>
                {reviewed ? t.markUnreviewed : t.markReviewed}
              </button>
              <button className="text-link" onClick={onOpenFollowUp}>{t.openInFollowups} <ArrowUpRight size={13} /></button>
            </div>
          )}
          <small>{t.note}</small>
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

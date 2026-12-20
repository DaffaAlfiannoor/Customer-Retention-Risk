import { useMemo, useState } from 'react';
import { Check, Copy, Sparkles } from 'lucide-react';
import type { Customer, Dataset, Risk } from '../data';
import { draftFor, pct } from '../data';
import type { Lang } from '../i18n';
import { COPY, packageLabel, riskLabel } from '../i18n';
import { PageHeading, RiskBadge } from '../components';

export function FollowUps({ dataset, drafts, onDraft, onGenerateDraft, reviewed, onReviewed, onSelect, lang }: {
  dataset: Dataset; drafts: Record<string, string>; onDraft: (id: string, text: string) => void;
  onGenerateDraft: (c: Customer) => Promise<void>;
  reviewed: Record<string, boolean>; onReviewed: (id: string, value: boolean) => void; onSelect: (c: Customer) => void;
  lang: Lang;
}) {
  const [riskFilter, setRiskFilter] = useState<'All' | Risk>('All');
  const [copied, setCopied] = useState('');
  const [generatingId, setGeneratingId] = useState('');
  const [limit, setLimit] = useState(20);
  const t = COPY[lang].followups;

  const queue = useMemo(
    () => dataset.customers
      .filter((c) => c.risk !== 'Active')
      .sort((a, b) => b.probability - a.probability || a.recentAttendanceRate - b.recentAttendanceRate),
    [dataset.customers],
  );
  const shown = queue.filter((c) => riskFilter === 'All' || c.risk === riskFilter);
  const ready = Object.keys(drafts).length;
  const done = Object.values(reviewed).filter(Boolean).length;

  const copy = async (customer: Customer) => {
    await navigator.clipboard?.writeText(drafts[customer.id] ?? draftFor(customer));
    setCopied(customer.id);
    setTimeout(() => setCopied(''), 1600);
  };

  const handleGenerate = async (customer: Customer) => {
    setGeneratingId(customer.id);
    try {
      await onGenerateDraft(customer);
    } finally {
      setGeneratingId((current) => (current === customer.id ? '' : current));
    }
  };

  return (
    <>
      <PageHeading
        eyebrow={t.eyebrow(queue.length, ready, done)}
        title={t.title}
        lede={t.lede}
      />
      <div className="filter-row followup-filters">
        <button className={riskFilter === 'All' ? 'filter active' : 'filter'} onClick={() => setRiskFilter('All')}>{t.all} <b>{queue.length}</b></button>
        <button className={riskFilter === 'At risk' ? 'filter active' : 'filter'} onClick={() => setRiskFilter('At risk')}>{riskLabel('At risk', lang)} <b>{queue.filter((c) => c.risk === 'At risk').length}</b></button>
        <button className={riskFilter === 'Need attention' ? 'filter active' : 'filter'} onClick={() => setRiskFilter('Need attention')}>{riskLabel('Need attention', lang)} <b>{queue.filter((c) => c.risk === 'Need attention').length}</b></button>
      </div>

      <div className="followup-list">
        {shown.slice(0, limit).map((c) => {
          const text = drafts[c.id] ?? '';
          const isReviewed = Boolean(reviewed[c.id]);
          return (
            <article className={`followup-card panel ${isReviewed ? 'is-reviewed' : ''}`} key={c.id}>
              <div className="followup-head">
                <button className="followup-person" onClick={() => onSelect(c)}>
                  <div className="avatar" style={{ background: c.risk === 'At risk' ? 'var(--coral)' : 'var(--lime)' }}>{c.id.slice(-3)}</div>
                  <div><strong>{c.name?.trim() || c.id}</strong><span>{c.name?.trim() ? `${c.id} · ` : ''}{packageLabel(c.packageType, lang)} · {c.coachId} · {t.modelScore} {pct(c.probability)}</span></div>
                </button>
                <RiskBadge risk={c.risk} lang={lang} />
              </div>
              <div className="followup-facts">
                <span>{t.attendance} <b>{pct(c.attendanceRate)}</b></span>
                <span>{t.last30d} <b>{pct(c.recentAttendanceRate)}</b></span>
                <span>{t.lastVisit} <b>{c.daysSinceLastVisit}d</b></span>
                <span>{t.packageUsed} <b>{pct(c.packageUsageRatio)}</b></span>
                <span>{t.expires} <b>{c.daysToPackageExpiry}d</b></span>
              </div>
              {text
                ? <textarea value={text} onChange={(event) => onDraft(c.id, event.target.value)} />
                : <p className="followup-hint">{t.signals}: {c.signals.slice(0, 2).map((s) => s.label.toLowerCase()).join(' · ') || t.none}</p>}
              <div className="followup-actions">
                {text
                  ? (
                    <>
                      <button className="secondary-button" onClick={() => copy(c)}>{copied === c.id ? <Check size={13} /> : <Copy size={13} />} {copied === c.id ? t.copied : t.copy}</button>
                      <button className="secondary-button" onClick={() => onReviewed(c.id, !isReviewed)}>{isReviewed ? t.markUnreviewed : t.markReviewed}</button>
                    </>
                  )
                  : (
                    <button
                      className="secondary-button"
                      disabled={generatingId === c.id}
                      onClick={() => handleGenerate(c)}
                    >
                      <Sparkles size={13} /> {generatingId === c.id ? t.generating : t.generateDraft}
                    </button>
                  )}
              </div>
            </article>
          );
        })}
      </div>
      {shown.length > limit && (
        <button className="ghost-button load-more" onClick={() => setLimit((value) => value + 20)}>
          {t.showMore(Math.min(20, shown.length - limit))}
        </button>
      )}
      {shown.length === 0 && <p className="empty-note">{t.empty}</p>}
      <p className="disclaimer">{t.disclaimer}</p>
    </>
  );
}

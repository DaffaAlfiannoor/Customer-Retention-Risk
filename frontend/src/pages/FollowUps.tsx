import { useMemo, useState } from 'react';
import { Check, Copy, Sparkles } from 'lucide-react';
import type { Customer, Dataset, Risk } from '../data';
import { draftFor, pct } from '../data';
import { PageHeading, RiskBadge } from '../components';

export function FollowUps({ dataset, drafts, onDraft, onGenerateDraft, reviewed, onReviewed, onSelect }: {
  dataset: Dataset; drafts: Record<string, string>; onDraft: (id: string, text: string) => void;
  onGenerateDraft: (c: Customer) => Promise<void>;
  reviewed: Record<string, boolean>; onReviewed: (id: string, value: boolean) => void; onSelect: (c: Customer) => void;
}) {
  const [riskFilter, setRiskFilter] = useState<'All' | Risk>('All');
  const [copied, setCopied] = useState('');
  const [copyError, setCopyError] = useState('');
  const [generatingId, setGeneratingId] = useState('');
  const [limit, setLimit] = useState(20);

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
    try {
      if (!navigator.clipboard) throw new Error('Clipboard is not available.');
      await navigator.clipboard.writeText(drafts[customer.id] ?? draftFor(customer));
      setCopied(customer.id);
      setCopyError('');
      setTimeout(() => setCopied(''), 1600);
    } catch {
      setCopyError('Could not copy to clipboard. Select the text and copy it manually.');
    }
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
        eyebrow={`${queue.length} customers to contact · ${ready} drafts ready · ${done} reviewed`}
        title="Follow-ups"
        lede="Draft a message from each customer's own activity, then review it before sending."
      />
      <div className="filter-row followup-filters">
        <button className={riskFilter === 'All' ? 'filter active' : 'filter'} onClick={() => setRiskFilter('All')}>All <b>{queue.length}</b></button>
        <button className={riskFilter === 'At risk' ? 'filter active' : 'filter'} onClick={() => setRiskFilter('At risk')}>At risk <b>{queue.filter((c) => c.risk === 'At risk').length}</b></button>
        <button className={riskFilter === 'Need attention' ? 'filter active' : 'filter'} onClick={() => setRiskFilter('Need attention')}>Need attention <b>{queue.filter((c) => c.risk === 'Need attention').length}</b></button>
      </div>

      {copyError && <p className="form-error" role="alert">{copyError}</p>}

      <div className="followup-list">
        {shown.slice(0, limit).map((c) => {
          const text = drafts[c.id] ?? '';
          const isReviewed = Boolean(reviewed[c.id]);
          const handleGenerate = async (customer: Customer) => {
    setGeneratingId(customer.id);
    try {
      await onGenerateDraft(customer);
    } finally {
      setGeneratingId((current) => (current === customer.id ? '' : current));
    }
  };

  return (
            <article className={`followup-card panel ${isReviewed ? 'is-reviewed' : ''}`} key={c.id}>
              <div className="followup-head">
                <button className="followup-person" onClick={() => onSelect(c)}>
                  <div className="avatar" style={{ background: c.risk === 'At risk' ? 'var(--coral)' : 'var(--lime)' }}>{c.id.slice(-3)}</div>
                  <div><strong>{c.id}</strong><span>{c.packageType} · coach {c.coachId} · model score {pct(c.probability)}</span></div>
                </button>
                <RiskBadge risk={c.risk} />
              </div>
              <div className="followup-facts">
                <span>Attendance <b>{pct(c.attendanceRate)}</b></span>
                <span>Last 30d <b>{pct(c.recentAttendanceRate)}</b></span>
                <span>Last visit <b>{c.daysSinceLastVisit}d</b></span>
                <span>Package used <b>{pct(c.packageUsageRatio)}</b></span>
                <span>Expires <b>{c.daysToPackageExpiry}d</b></span>
              </div>
              {text
                ? <textarea value={text} onChange={(event) => onDraft(c.id, event.target.value)} aria-label={`Follow-up draft for ${c.id}`} />
                : <p className="followup-hint">Signals: {c.signals.slice(0, 2).map((s) => s.label.toLowerCase()).join(' · ') || 'none'}</p>}
              <div className="followup-actions">
                {text
                  ? (
                    <>
                      <button className="secondary-button" onClick={() => copy(c)}>{copied === c.id ? <Check size={13} /> : <Copy size={13} />} {copied === c.id ? 'Copied' : 'Copy'}</button>
                      <button className="secondary-button" onClick={() => onReviewed(c.id, !isReviewed)}>{isReviewed ? 'Mark unreviewed' : 'Mark reviewed'}</button>
                    </>
                  )
                  : (
                    <button
                      className="secondary-button"
                      disabled={generatingId === c.id}
                      onClick={() => handleGenerate(c)}
                    >
                      <Sparkles size={13} /> {generatingId === c.id ? 'Generating…' : 'Generate draft'}
                    </button>
                  )}
              </div>
            </article>
          );
        })}
      </div>
      {shown.length > limit && (
        <button className="ghost-button load-more" onClick={() => setLimit((value) => value + 20)}>
          Show {Math.min(20, shown.length - limit)} more
        </button>
      )}
      {shown.length === 0 && <p className="empty-note">No customers in this segment.</p>}
      <p className="disclaimer">Drafts are generated 1-by-1 via FastAPI + Gemini (with template fallback). Always review before sending.</p>
    </>
  );
}

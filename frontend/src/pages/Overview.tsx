import { useMemo, useState } from 'react';
import { ArrowUpRight, MessageSquareText, Sparkles, Users, Zap, HeartPulse } from 'lucide-react';
import type { Customer, Dataset, Risk } from '../data';
import { pct } from '../data';
import type { Lang } from '../i18n';
import { COPY, formatDate } from '../i18n';
import { CustomerDetail, LineChart, PageHeading, Queue, StatTile } from '../components';

export function Overview({ dataset, selected, onSelect, drafts, onDraft, reviewed, onReviewed, onOpenFollowUp, onRename, onOpenCustomers, lang, latestDate }: {
  dataset: Dataset; selected: Customer; onSelect: (c: Customer) => void;
  drafts: Record<string, string>; onDraft: (id: string, text: string) => void;
  reviewed: Record<string, boolean>; onReviewed: (id: string, value: boolean) => void;
  onOpenFollowUp: () => void; onRename?: (id: string, name: string) => void; onOpenCustomers: () => void;
  lang: Lang; latestDate: string;
}) {
  const [riskFilter, setRiskFilter] = useState<'All' | Risk>('All');
  const customers = dataset.customers;
  const t = COPY[lang].overview;
  const dateLabel = formatDate(latestDate, lang);

  const queue = useMemo(
    () => customers.filter((c) => c.risk !== 'Active').sort((a, b) => b.probability - a.probability || a.recentAttendanceRate - b.recentAttendanceRate),
    [customers],
  );
  const totals = useMemo(() => ({
    atRisk: customers.filter((c) => c.risk === 'At risk').length,
    needAttention: customers.filter((c) => c.risk === 'Need attention').length,
    active: customers.filter((c) => c.risk === 'Active').length,
  }), [customers]);

  const weekly = dataset.meta.weekly;
  const maxReschedule = Math.max(...weekly.reschedules, 1);
  const rescheduleSeries = weekly.reschedules.map((value) => (value / maxReschedule) * 100);

  return (
    <>
      <PageHeading
        eyebrow={t.eyebrow(dateLabel, dataset.meta.totalCustomers.toLocaleString())}
        title={t.title}
        lede={t.lede}
        action={<button className="primary-button" onClick={onOpenCustomers}><Users size={17} /> {t.viewAll}</button>}
      />
      <section className="metrics">
        <StatTile
          tone="dark" label={t.tracked} value={dataset.meta.totalCustomers.toLocaleString()}
          note={t.trackedNote} icon={<Users size={17} />}
        />
        <StatTile
          label={t.attention} value={(totals.atRisk + totals.needAttention).toLocaleString()}
          note={t.attentionNote(totals.atRisk, totals.needAttention)} icon={<Zap size={17} />}
          progress={{ width: ((totals.atRisk + totals.needAttention) / customers.length) * 100 }}
        />
        <StatTile
          label={t.healthy} value={pct(totals.active / customers.length)}
          note={t.healthyNote(totals.active.toLocaleString())} icon={<HeartPulse size={17} />}
          progress={{ width: (totals.active / customers.length) * 100, lime: true }}
        />
        <StatTile
          tone="lavender" label={t.followupsReady} value={Object.keys(drafts).length.toLocaleString()}
          note={t.followupsNote} icon={<MessageSquareText size={17} />}
          action={<button className="text-link" onClick={onOpenFollowUp}>{t.reviewDrafts} <ArrowUpRight size={14} /></button>}
        />
      </section>

      <section className="workspace">
        <Queue
          customers={queue} riskFilter={riskFilter} onRiskFilter={setRiskFilter}
          onSelect={onSelect} selectedId={selected.id} limit={5} lang={lang}
        />
        <div className="right-column">
          <div className="pulse-panel panel">
            <div className="panel-header">
              <div><h2>{t.pulseTitle}</h2><p>{t.pulseSub}</p></div>
              <span className="range">{t.attendance}</span>
            </div>
            <LineChart
              labels={weekly.labels}
              series={[
                { values: weekly.attendance, color: 'var(--ink)' },
                { values: rescheduleSeries, color: 'var(--coral)', dashed: true },
              ]}
            />
            <div className="chart-legend">
              <span><i className="legend-dark" /> {t.attendance} {weekly.attendance[weekly.attendance.length - 1]}%</span>
              <span><i className="legend-coral" /> {t.reschedules} {weekly.reschedules[weekly.reschedules.length - 1]}</span>
              <span className="chart-note">{t.rescheduleNote} <ArrowUpRight size={13} /></span>
            </div>
          </div>
          <div className="tip">
            <div className="tip-icon"><Sparkles size={17} /></div>
            <div>
              <strong>{t.tipTitle}</strong>
              <p>{t.tipBody(totals.atRisk)}</p>
            </div>
          </div>
        </div>
      </section>

      <CustomerDetail
        customer={selected} draft={drafts[selected.id] ?? ''} onDraft={onDraft}
        reviewed={Boolean(reviewed[selected.id])} onReviewed={onReviewed} onOpenFollowUp={onOpenFollowUp} onRename={onRename} lang={lang}
      />
    </>
  );
}

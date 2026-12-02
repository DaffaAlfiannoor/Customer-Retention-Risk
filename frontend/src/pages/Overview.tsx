import { useMemo, useState } from 'react';
import { ArrowUpRight, MessageSquareText, Sparkles, Users, Zap, HeartPulse } from 'lucide-react';
import type { Customer, Dataset, Risk } from '../data';
import { pct } from '../data';
import { CustomerDetail, LineChart, PageHeading, Queue, StatTile } from '../components';

export function Overview({ dataset, selected, onSelect, drafts, onDraft, reviewed, onReviewed, onOpenFollowUp, onOpenCustomers }: {
  dataset: Dataset; selected: Customer; onSelect: (c: Customer) => void;
  drafts: Record<string, string>; onDraft: (id: string, text: string) => void;
  reviewed: Record<string, boolean>; onReviewed: (id: string, value: boolean) => void;
  onOpenFollowUp: () => void; onOpenCustomers: () => void;
}) {
  const [riskFilter, setRiskFilter] = useState<'All' | Risk>('All');
  const customers = dataset.customers;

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
        eyebrow={`Data as of ${dataset.meta.cutoff} · ${dataset.meta.totalCustomers.toLocaleString()} customers`}
        title="Good morning, Andi"
        lede="A clear view of who may need a thoughtful check-in today."
        action={<button className="primary-button" onClick={onOpenCustomers}><Users size={17} /> View all customers</button>}
      />
      <section className="metrics">
        <StatTile
          tone="dark" label="Customers tracked" value={dataset.meta.totalCustomers.toLocaleString()}
          note="one row per customer at the cutoff" icon={<Users size={17} />}
        />
        <StatTile
          label="Need your attention" value={(totals.atRisk + totals.needAttention).toLocaleString()}
          note={`${totals.atRisk} at risk · ${totals.needAttention} need attention`} icon={<Zap size={17} />}
          progress={{ width: ((totals.atRisk + totals.needAttention) / customers.length) * 100 }}
        />
        <StatTile
          label="Healthy rhythm" value={pct(totals.active / customers.length)}
          note={`${totals.active.toLocaleString()} customers below the 50% threshold`} icon={<HeartPulse size={17} />}
          progress={{ width: (totals.active / customers.length) * 100, lime: true }}
        />
        <StatTile
          tone="lavender" label="Follow-ups ready" value={Object.keys(drafts).length.toLocaleString()}
          note="Drafts waiting for review" icon={<MessageSquareText size={17} />}
          action={<button className="text-link" onClick={onOpenFollowUp}>Review drafts <ArrowUpRight size={14} /></button>}
        />
      </section>

      <section className="workspace">
        <Queue
          customers={queue} riskFilter={riskFilter} onRiskFilter={setRiskFilter}
          onSelect={onSelect} selectedId={selected.id} limit={5}
        />
        <div className="right-column">
          <div className="pulse-panel panel">
            <div className="panel-header">
              <div><h2>Activity pulse</h2><p>All customers, last 6 weeks before cutoff</p></div>
              <span className="range">Attendance</span>
            </div>
            <LineChart
              labels={weekly.labels}
              series={[
                { values: weekly.attendance, color: 'var(--ink)' },
                { values: rescheduleSeries, color: 'var(--coral)', dashed: true },
              ]}
            />
            <div className="chart-legend">
              <span><i className="legend-dark" /> Attendance {weekly.attendance[weekly.attendance.length - 1]}%</span>
              <span><i className="legend-coral" /> Reschedules {weekly.reschedules[weekly.reschedules.length - 1]}</span>
              <span className="chart-note">Reschedule line scaled to its peak <ArrowUpRight size={13} /></span>
            </div>
          </div>
          <div className="tip">
            <div className="tip-icon"><Sparkles size={17} /></div>
            <div>
              <strong>A small check-in can go a long way</strong>
              <p>{totals.atRisk} customers score above 75% likelihood. Start there.</p>
            </div>
          </div>
        </div>
      </section>

      <CustomerDetail
        customer={selected} draft={drafts[selected.id] ?? ''} onDraft={onDraft}
        reviewed={Boolean(reviewed[selected.id])} onReviewed={onReviewed} onOpenFollowUp={onOpenFollowUp}
      />
    </>
  );
}

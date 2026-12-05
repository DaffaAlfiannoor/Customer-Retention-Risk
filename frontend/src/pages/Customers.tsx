import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Plus, Search } from 'lucide-react';
import type { Customer, Dataset, Risk } from '../data';
import { PACKAGES, pct, RISKS } from '../data';
import { exportCustomersToExcel } from '../excel';
import { CustomerDetail, PageHeading, RiskBadge } from '../components';




export function Customers({ dataset, selected, onSelect, drafts, onDraft, reviewed, onReviewed, onOpenFollowUp, pageSize, onOpenAddCustomer }: {
  dataset: Dataset; selected: Customer; onSelect: (c: Customer) => void;
  drafts: Record<string, string>; onDraft: (id: string, text: string) => void;
  reviewed: Record<string, boolean>; onReviewed: (id: string, value: boolean) => void; onOpenFollowUp: () => void;
  pageSize: number; onOpenAddCustomer: () => void;
}) {
  const [query, setQuery] = useState('');
  const [risk, setRisk] = useState<'All' | Risk>('All');
  const [pkg, setPkg] = useState('All');
  const [page, setPage] = useState(0);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return dataset.customers
      .filter((c) => (risk === 'All' || c.risk === risk) && (pkg === 'All' || c.packageType === pkg))
      .filter((c) => !needle || c.id.toLowerCase().includes(needle) || c.coachId.toLowerCase().includes(needle))
      .sort((a, b) => b.probability - a.probability || a.id.localeCompare(b.id));
  }, [dataset.customers, query, risk, pkg]);

  const pageCount = Math.max(Math.ceil(filtered.length / pageSize), 1);
  useEffect(() => { setPage(0); }, [query, risk, pkg, pageSize]);
  const rows = filtered.slice(page * pageSize, (page + 1) * pageSize);

  return (
    <>
      <PageHeading
        eyebrow={`${dataset.meta.totalCustomers.toLocaleString()} customers · cutoff ${dataset.meta.cutoff}`}
        title="Customers"
        lede="Every customer ranked by the model's follow-up likelihood."
        action={
          <div className="heading-actions">
            <button
              className="ghost-button"
              onClick={() => exportCustomersToExcel(filtered)}
              disabled={filtered.length === 0}
              title={`Export ${filtered.length.toLocaleString()} customers to Excel (.xlsx)`}
            >
              <Download size={15} /> Export Excel ({filtered.length.toLocaleString()})
            </button>
            <button className="primary-button" onClick={onOpenAddCustomer}>
              <Plus size={15} /> Add customer
            </button>
          </div>
        }
      />
      <section className="panel table-panel">
        <div className="table-controls">
          <label className="search-box">
            <Search size={15} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search customer or coach id" aria-label="Search customer or coach id" />
          </label>
          <div className="segmented">
            <button className={risk === 'All' ? 'filter active' : 'filter'} onClick={() => setRisk('All')}>All <b>{dataset.customers.length}</b></button>
            {RISKS.map((value) => (
              <button key={value} className={risk === value ? 'filter active' : 'filter'} onClick={() => setRisk(value)}>
                {value} <b>{dataset.customers.filter((c) => c.risk === value).length}</b>
              </button>
            ))}
          </div>
          <select value={pkg} onChange={(event) => setPkg(event.target.value)} aria-label="Filter by package">
            <option value="All">All packages</option>
            {PACKAGES.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </div>

        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Customer</th><th>Risk</th><th>Model score</th><th>Package</th>
                <th>Attendance</th><th>Last 30d</th><th>Last visit</th>
                <th>Usage</th><th>Resched.</th><th>Admin</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr
                  key={c.id}
                  className={selected.id === c.id ? 'selected' : undefined}
                  tabIndex={0}
                  onClick={() => onSelect(c)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onSelect(c);
                    }
                  }}
                >
                  <td><strong>{c.id}</strong><span>{c.coachId}</span></td>
                  <td><RiskBadge risk={c.risk} /></td>
                  <td><span className="score-chip">{pct(c.probability)}</span></td>
                  <td>{c.packageType}</td>
                  <td>{pct(c.attendanceRate)}</td>
                  <td>{pct(c.recentAttendanceRate)}</td>
                  <td>{c.daysSinceLastVisit}d</td>
                  <td>{pct(c.packageUsageRatio)}</td>
                  <td>{c.rescheduleCount}</td>
                  <td>{c.adminContactCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="empty-note">No customer matches these filters.</p>}
        </div>

        <div className="pager">
          <span>{filtered.length.toLocaleString()} customers · page {page + 1} of {pageCount}</span>
          <div>
            <button className="ghost-button" disabled={page === 0} onClick={() => setPage((p) => p - 1)}><ChevronLeft size={15} /> Prev</button>
            <button className="ghost-button" disabled={page >= pageCount - 1} onClick={() => setPage((p) => p + 1)}>Next <ChevronRight size={15} /></button>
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

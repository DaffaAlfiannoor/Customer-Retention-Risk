import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Plus, Search } from 'lucide-react';
import type { Customer, Dataset, Risk } from '../data';
import { PACKAGES, pct, RISKS } from '../data';
import { exportCustomersToExcel } from '../excel';
import type { Lang } from '../i18n';
import { COPY, formatDate, packageLabel, riskLabel } from '../i18n';
import { CustomerDetail, PageHeading, RiskBadge } from '../components';

export function Customers({ dataset, selected, onSelect, drafts, onDraft, reviewed, onReviewed, onOpenFollowUp, onRename, pageSize, onPageSize, onOpenAddCustomer, lang, latestDate }: {
  dataset: Dataset; selected: Customer; onSelect: (c: Customer) => void;
  drafts: Record<string, string>; onDraft: (id: string, text: string) => void;
  reviewed: Record<string, boolean>; onReviewed: (id: string, value: boolean) => void; onOpenFollowUp: () => void;
  onRename?: (id: string, name: string) => void;
  pageSize: number; onPageSize: (value: number) => void; onOpenAddCustomer: () => void;
  lang: Lang; latestDate: string;
}) {
  const [query, setQuery] = useState('');
  const [risk, setRisk] = useState<'All' | Risk>('All');
  const [pkg, setPkg] = useState('All');
  const [page, setPage] = useState(0);
  const t = COPY[lang].customers;
  const dateLabel = formatDate(latestDate, lang);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return dataset.customers
      .filter((c) => (risk === 'All' || c.risk === risk) && (pkg === 'All' || c.packageType === pkg))
      .filter((c) => !needle || c.id.toLowerCase().includes(needle) || c.coachId.toLowerCase().includes(needle) || (c.name ?? '').toLowerCase().includes(needle))
      .sort((a, b) => b.probability - a.probability || a.id.localeCompare(b.id));
  }, [dataset.customers, query, risk, pkg]);

  const pageCount = Math.max(Math.ceil(filtered.length / pageSize), 1);
  useEffect(() => { setPage(0); }, [query, risk, pkg, pageSize]);
  const rows = filtered.slice(page * pageSize, (page + 1) * pageSize);

  return (
    <>
      <PageHeading
        eyebrow={t.eyebrow(dataset.meta.totalCustomers.toLocaleString(), dateLabel)}
        title={t.title}
        lede={t.lede}
        action={
          <div className="heading-actions">
            <button
              className="ghost-button"
              onClick={() => exportCustomersToExcel(filtered)}
              disabled={filtered.length === 0}
              title={t.exportExcel(filtered.length.toLocaleString())}
            >
              <Download size={15} /> {t.exportExcel(filtered.length.toLocaleString())}
            </button>
            <button className="primary-button" onClick={onOpenAddCustomer}>
              <Plus size={15} /> {t.addCustomer}
            </button>
          </div>
        }
      />
      <section className="panel table-panel">
        <div className="table-controls">
          <label className="search-box">
            <Search size={15} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t.searchPlaceholder} />
          </label>
          <div className="segmented">
            <button className={risk === 'All' ? 'filter active' : 'filter'} onClick={() => setRisk('All')}>{t.all} <b>{dataset.customers.length}</b></button>
            {RISKS.map((value) => (
              <button key={value} className={risk === value ? 'filter active' : 'filter'} onClick={() => setRisk(value)}>
                {riskLabel(value, lang)} <b>{dataset.customers.filter((c) => c.risk === value).length}</b>
              </button>
            ))}
          </div>
          <div className="select-group">
            <select value={pkg} onChange={(event) => setPkg(event.target.value)} aria-label={t.allPackages}>
              <option value="All">{t.allPackages}</option>
              {PACKAGES.map((value) => <option key={value} value={value}>{packageLabel(value, lang)}</option>)}
            </select>
            <select value={String(pageSize)} onChange={(event) => onPageSize(Number(event.target.value))} aria-label={t.rowsPerPage}>
              {[10, 25, 50, 100].map((value) => <option key={value} value={value}>{value} {t.rowsPerPage}</option>)}
            </select>
          </div>
        </div>

        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                {t.cols.map((col) => <th key={col}>{col}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className={selected.id === c.id ? 'selected' : undefined} onClick={() => onSelect(c)}>
                  <td><strong>{c.name?.trim() || c.id}</strong><span>{c.id} · {c.coachId}</span></td>
                  <td><RiskBadge risk={c.risk} lang={lang} /></td>
                  <td><span className="score-chip">{pct(c.probability)}</span></td>
                  <td>{packageLabel(c.packageType, lang)}</td>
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
          {rows.length === 0 && <p className="empty-note">{t.empty}</p>}
        </div>

        <div className="pager">
          <span>{t.pager(filtered.length.toLocaleString(), page + 1, pageCount)}</span>
          <div>
            <button className="ghost-button" disabled={page === 0} onClick={() => setPage((p) => p - 1)}><ChevronLeft size={15} /> {t.prev}</button>
            <button className="ghost-button" disabled={page >= pageCount - 1} onClick={() => setPage((p) => p + 1)}>{t.next} <ChevronRight size={15} /></button>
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

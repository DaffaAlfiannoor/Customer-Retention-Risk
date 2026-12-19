import { useMemo, useState } from 'react';
import type { Dataset, Risk } from '../data';
import { pct, RISKS, PACKAGES } from '../data';
import type { Lang } from '../i18n';
import { COPY, formatDate, packageLabel, riskLabel, signalLabel } from '../i18n';
import { BarList, LineChart, PageHeading, RiskBadge } from '../components';

export function Activity({ dataset, lang, latestDate }: { dataset: Dataset; lang: Lang; latestDate: string }) {
  const [tier, setTier] = useState<Risk>('At risk');
  const customers = dataset.customers;
  const labels = dataset.meta.weekly.labels;
  const t = COPY[lang].activity;
  const dateLabel = formatDate(latestDate, lang);

  const tierSeries = useMemo(
    () => labels.map((_, week) => {
      const group = customers.filter((c) => c.risk === tier);
      const attended = group.reduce((sum, c) => sum + c.weekly.attended[week], 0);
      const scheduled = group.reduce((sum, c) => sum + c.weekly.scheduled[week], 0);
      return scheduled ? Math.round((attended / scheduled) * 1000) / 10 : 0;
    }),
    [customers, labels, tier],
  );
  const cohortSeries = dataset.meta.weekly.attendance;

  const signalRows = useMemo(() => {
    const counts = new Map<string, { label: string; count: number }>();
    customers.forEach((c) => c.signals.forEach((s) => {
      const label = signalLabel(s.key, s.label, lang);
      const entry = counts.get(s.key) ?? { label, count: 0 };
      entry.count += 1;
      counts.set(s.key, entry);
    }));
    return [...counts.values()].sort((a, b) => b.count - a.count)
      .map((s) => ({ label: s.label, value: s.count, detail: `${Math.round((s.count / customers.length) * 100)}%` }));
  }, [customers]);

  const tierRows = RISKS.map((risk) => ({
    label: riskLabel(risk, lang),
    value: customers.filter((c) => c.risk === risk).length,
    detail: customers.filter((c) => c.risk === risk).length.toLocaleString(),
  }));

  const packageRows = PACKAGES.map((pkg) => {
    const group = customers.filter((c) => c.packageType === pkg);
    return { label: packageLabel(pkg, lang), value: group.length, detail: `${group.length.toLocaleString()} · ${pct(group.filter((c) => c.risk === 'At risk').length / Math.max(group.length, 1))} ${t.atRiskSuffix}` };
  });

  const averages = RISKS.map((risk) => {
    const group = customers.filter((c) => c.risk === risk);
    const mean = (pick: (c: (typeof group)[number]) => number) => group.reduce((sum, c) => sum + pick(c), 0) / Math.max(group.length, 1);
    return {
      risk, count: group.length,
      attendance: mean((c) => c.attendanceRate),
      recent: mean((c) => c.recentAttendanceRate),
      usage: mean((c) => c.packageUsageRatio),
      days: mean((c) => c.daysSinceLastVisit),
      score: mean((c) => c.probability),
    };
  });

  return (
    <>
      <PageHeading
        eyebrow={t.eyebrow(customers.length.toLocaleString(), dateLabel)}
        title={t.title}
        lede={t.lede}
      />
      <section className="workspace">
        <div className="pulse-panel panel">
          <div className="panel-header">
            <div><h2>{t.weeklyByTier}</h2><p>{riskLabel(tier, lang)} {t.vsWholeBase}</p></div>
            <select value={tier} onChange={(event) => setTier(event.target.value as Risk)}>
              {RISKS.map((risk) => <option key={risk} value={risk}>{riskLabel(risk, lang)}</option>)}
            </select>
          </div>
          <LineChart
            labels={labels}
            series={[
              { values: tierSeries, color: 'var(--ink)' },
              { values: cohortSeries, color: 'var(--coral)', dashed: true },
            ]}
          />
          <div className="chart-legend">
            <span><i className="legend-dark" /> {riskLabel(tier, lang)}</span>
            <span><i className="legend-coral" /> {t.allCustomers}</span>
          </div>
        </div>
        <BarList title={t.byTier} subtitle={t.modelBand} rows={tierRows} />
      </section>

      <section className="workspace activity-grid">
        <BarList title={t.signalsRaised} subtitle={t.signalsSub} rows={signalRows} />
        <BarList title={t.byPackage} subtitle={t.byPackageSub} rows={packageRows} />
      </section>

      <section className="panel table-panel">
        <div className="panel-header table-title"><div><h2>{t.avgTitle}</h2><p>{t.avgSub}</p></div></div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>{t.avgCols.map((col) => <th key={col}>{col}</th>)}</tr>
            </thead>
            <tbody>
              {averages.map((row) => (
                <tr key={row.risk}>
                  <td><RiskBadge risk={row.risk} lang={lang} /></td>
                  <td>{row.count.toLocaleString()}</td>
                  <td>{pct(row.attendance)}</td>
                  <td>{pct(row.recent)}</td>
                  <td>{pct(row.usage)}</td>
                  <td>{row.days.toFixed(1)}d</td>
                  <td><span className="score-chip">{pct(row.score)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

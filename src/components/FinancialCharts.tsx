import { useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { formatFY, formatInr, formatInrCompact, formatPercent } from '../domain/format.ts'
import type { StoryViewModel, YearStatus } from '../domain/types.ts'

interface FinancialChartsProps {
  model: StoryViewModel
}

interface ChartRow {
  fy: string
  fyLabel: string
  revenue: number | null
  profit: number | null
  status: YearStatus
  sourceId: string | null
}

interface ChartTooltipProps {
  active?: boolean
  payload?: ReadonlyArray<{ payload?: ChartRow }>
  metric: 'revenue' | 'profit'
}

function StatusLabel(status: YearStatus): string {
  switch (status) {
    case 'reported':
      return 'Reported'
    case 'revised':
      return 'Revised'
    case 'missing':
      return 'No accounts'
    case 'disputed':
      return 'Disputed'
    case 'suspicious':
      return 'Questionable'
  }
}

function CustomChartTooltip({ active, payload, metric }: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null
  const row = payload[0]?.payload
  if (!row) return null

  const value = metric === 'revenue' ? row.revenue : row.profit

  return (
    <div className="chart-tooltip">
      <strong>{formatFY(row.fy)}</strong>
      <div className="tabular">
        {metric === 'revenue' ? 'Revenue' : 'Profit'}: {formatInr(value)}
      </div>
      <div>
        Status: {StatusLabel(row.status)}
        {row.sourceId ? ` (${row.sourceId})` : ''}
      </div>
    </div>
  )
}

const DEFAULT_WINDOW = 10

export function FinancialCharts({ model }: FinancialChartsProps) {
  const [rangeMode, setRangeMode] = useState<'all' | 'recent'>('all')
  const showRangeControl = model.years.length > 12

  const visibleYears = useMemo(() => {
    if (!showRangeControl || rangeMode === 'all') {
      return model.years
    }
    return model.years.slice(-DEFAULT_WINDOW)
  }, [model.years, rangeMode, showRangeControl])

  const chartData: ChartRow[] = useMemo(
    () =>
      visibleYears.map((y) => ({
        fy: y.financialYear,
        fyLabel: y.financialYear,
        revenue: y.accounts ? y.accounts.revenueInr : null,
        profit: y.accounts ? y.accounts.profitInr : null,
        status: y.status,
        sourceId: y.accounts ? y.accounts.id : null,
      })),
    [visibleYears],
  )

  const suspiciousIssues = model.issues.filter((i) => i.kind === 'suspicious_figure')
  const missingYears = model.years.filter((y) => y.status === 'missing')
  const disputedYears = model.years.filter((y) => y.status === 'disputed')

  return (
    <section className="report-section" id="financials" aria-labelledby="financials-heading">
      <h2 id="financials-heading" className="section-heading">
        Financial performance
      </h2>
      <p className="section-lead">
        Revenue and profit are plotted separately in Indian Rupees (INR) so scale differences never
        hide losses or swings. Missing and disputed years stay blank rather than zero.
      </p>

      {model.years.length === 0 ? (
        <div className="empty-state">No financial years available to chart in this dataset.</div>
      ) : (
        <div className="charts-layout">
          <div className="charts-column">
            {showRangeControl ? (
              <div className="chart-controls">
                <span>
                  Showing {visibleYears.length} of {model.years.length} financial years
                </span>
                <div className="chart-range-buttons" role="group" aria-label="Chart range">
                  <button
                    type="button"
                    className={`btn ${rangeMode === 'all' ? 'btn-primary' : ''}`}
                    onClick={() => setRangeMode('all')}
                  >
                    All years
                  </button>
                  <button
                    type="button"
                    className={`btn ${rangeMode === 'recent' ? 'btn-primary' : ''}`}
                    onClick={() => setRangeMode('recent')}
                  >
                    Last {DEFAULT_WINDOW} years
                  </button>
                </div>
              </div>
            ) : null}

            <div className="chart-panel">
              <div className="chart-panel-header">
                <h3 className="chart-title">Reported revenue</h3>
                <span className="chart-unit">INR (Indian numbering) · separate scale</span>
              </div>
              <div
                className="chart-container"
                role="img"
                aria-label="Bar chart of reported annual revenue in Indian Rupees by financial year"
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 10, right: 12, left: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2ded6" vertical={false} />
                    <XAxis
                      dataKey="fyLabel"
                      tick={{ fontSize: 11, fill: '#4a525a' }}
                      axisLine={{ stroke: '#c9c3b8' }}
                      tickLine={false}
                      interval={visibleYears.length > 14 ? 'preserveStartEnd' : 0}
                    />
                    <YAxis
                      tickFormatter={(v: number) => formatInrCompact(v)}
                      tick={{ fontSize: 11, fill: '#4a525a' }}
                      axisLine={false}
                      tickLine={false}
                      width={66}
                    />
                    <Tooltip
                      content={<CustomChartTooltip metric="revenue" />}
                      cursor={{ fill: 'rgba(15, 92, 102, 0.06)' }}
                    />
                    <Bar dataKey="revenue" radius={[2, 2, 0, 0]} maxBarSize={42}>
                      {chartData.map((entry) => (
                        <Cell
                          key={entry.fy}
                          fill={entry.status === 'suspicious' ? '#c96a0e' : '#0f5c66'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="chart-legend-note">
                <span className="legend-item">
                  <span className="legend-swatch teal" /> Reported / revised
                </span>
                <span className="legend-item">
                  <span className="legend-swatch amber" /> Questionable figure (uncorrected)
                </span>
                <span className="legend-item">
                  <span className="legend-swatch gap" /> Missing / disputed (blank, not zero)
                </span>
              </div>
            </div>

            <div className="chart-panel">
              <div className="chart-panel-header">
                <h3 className="chart-title">Reported profit / loss</h3>
                <span className="chart-unit">INR · zero baseline shown</span>
              </div>
              <div
                className="chart-container"
                role="img"
                aria-label="Bar chart of reported annual profit or loss in Indian Rupees with zero baseline"
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 10, right: 12, left: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2ded6" vertical={false} />
                    <XAxis
                      dataKey="fyLabel"
                      tick={{ fontSize: 11, fill: '#4a525a' }}
                      axisLine={{ stroke: '#c9c3b8' }}
                      tickLine={false}
                      interval={visibleYears.length > 14 ? 'preserveStartEnd' : 0}
                    />
                    <YAxis
                      tickFormatter={(v: number) => formatInrCompact(v)}
                      tick={{ fontSize: 11, fill: '#4a525a' }}
                      axisLine={false}
                      tickLine={false}
                      width={66}
                    />
                    <ReferenceLine y={0} stroke="#4a525a" strokeWidth={1.25} />
                    <Tooltip
                      content={<CustomChartTooltip metric="profit" />}
                      cursor={{ fill: 'rgba(15, 92, 102, 0.06)' }}
                    />
                    <Bar dataKey="profit" radius={[2, 2, 0, 0]} maxBarSize={42}>
                      {chartData.map((entry) => {
                        let fill = '#0f5c66'
                        if (entry.status === 'suspicious') {
                          fill = '#c96a0e'
                        } else if (entry.profit !== null && entry.profit < 0) {
                          fill = '#a62626'
                        }
                        return <Cell key={entry.fy} fill={fill} />
                      })}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="chart-legend-note">
                <span className="legend-item">
                  <span className="legend-swatch teal" /> Profit
                </span>
                <span className="legend-item">
                  <span className="legend-swatch red" /> Loss (below zero)
                </span>
                <span className="legend-item">
                  <span className="legend-swatch amber" /> Questionable figure (uncorrected)
                </span>
              </div>
            </div>
          </div>

          <aside className="chart-aside" aria-label="Chart notes and status summary">
            {suspiciousIssues.map((issue) => (
              <div key={issue.id} className="callout-box">
                <h3>{issue.title}</h3>
                <p>{issue.observed}</p>
                <p>{issue.uncertainty}</p>
                <p>
                  <strong>Source ID:</strong>{' '}
                  <span className="id-ref">{issue.sourceIds.join(', ')}</span>
                </p>
              </div>
            ))}

            <ul className="compact-status-list">
              <li>
                <span>Resolved accounts years</span>
                <strong className="tabular">{model.resolvedAccountsYearsCount}</strong>
              </li>
              <li>
                <span>Missing accounts years</span>
                <strong className="tabular">
                  {missingYears.length > 0
                    ? missingYears.map((y) => y.financialYear).join(', ')
                    : 'None'}
                </strong>
              </li>
              <li>
                <span>Disputed accounts years</span>
                <strong className="tabular">
                  {disputedYears.length > 0
                    ? disputedYears.map((y) => y.financialYear).join(', ')
                    : 'None'}
                </strong>
              </li>
            </ul>
          </aside>
        </div>
      )}

      {model.years.length > 0 ? (
        <details className="disclosure-block">
          <summary className="disclosure-summary">
            View exact INR financial table ({model.years.length} financial years)
          </summary>
          <div className="table-scroll">
            <table className="fin-table">
              <thead>
                <tr>
                  <th scope="col">Financial Year</th>
                  <th scope="col" className="num">
                    Revenue (INR)
                  </th>
                  <th scope="col" className="num">
                    Rev YoY
                  </th>
                  <th scope="col" className="num">
                    Profit / Loss (INR)
                  </th>
                  <th scope="col">Status</th>
                  <th scope="col">Filing Ref(s)</th>
                </tr>
              </thead>
              <tbody>
                {model.years.map((year, idx) => {
                  const prevYear = idx > 0 ? model.years[idx - 1] : null
                  const yoyTouchesSuspicious =
                    year.revenueYoY !== null &&
                    (year.status === 'suspicious' || prevYear?.status === 'suspicious')
                  const rowClass =
                    year.status === 'missing'
                      ? 'is-missing'
                      : year.status === 'suspicious'
                        ? 'is-suspicious'
                        : year.status === 'disputed'
                          ? 'is-disputed'
                          : ''
                  const profitNegative = year.accounts !== null && year.accounts.profitInr < 0

                  return (
                    <tr key={year.financialYear} className={rowClass}>
                      <td className="tabular">
                        <strong>{formatFY(year.financialYear)}</strong>
                      </td>
                      <td className="num tabular">
                        {year.accounts ? formatInr(year.accounts.revenueInr) : '—'}
                      </td>
                      <td className="num tabular">
                        {year.revenueYoY !== null
                          ? `${formatPercent(year.revenueYoY)}${yoyTouchesSuspicious ? '*' : ''}`
                          : '—'}
                      </td>
                      <td className={`num tabular ${profitNegative ? 'neg' : ''}`}>
                        {year.accounts ? formatInr(year.accounts.profitInr) : '—'}
                      </td>
                      <td>
                        <span className={`status-text ${year.status}`}>
                          {StatusLabel(year.status)}
                        </span>
                      </td>
                      <td className="id-ref">
                        {year.sourceIds.length > 0 ? year.sourceIds.join(', ') : '—'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {model.years.some((y) => y.status === 'suspicious') ? (
            <p className="table-footnote">
              * Year-on-year percentage compares against a questionable reported figure and should
              not be read as verified growth or decline.
            </p>
          ) : null}
        </details>
      ) : null}
    </section>
  )
}

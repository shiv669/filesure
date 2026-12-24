import { formatDate, formatFY, formatInr } from '../domain/format.ts'
import type { StoryViewModel } from '../domain/types.ts'

interface OverviewSectionProps {
  model: StoryViewModel
}

export function OverviewSection({ model }: OverviewSectionProps) {
  const latest = model.latestReported
  const unresolvedCount = model.issues.filter(
    (issue) => issue.severity === 'critical' || issue.severity === 'warning',
  ).length

  const summaryParts: string[] = []
  if (model.fyRange && latest) {
    summaryParts.push(
      `Across ${model.years.length} financial year${model.years.length === 1 ? '' : 's'} (${formatFY(model.fyRange.start)} to ${formatFY(model.fyRange.end)}), this source provides ${model.resolvedAccountsYearsCount} resolved accounts filing${model.resolvedAccountsYearsCount === 1 ? '' : 's'}.`,
    )
    const profitWord = latest.profitInr < 0 ? 'a reported loss of' : 'a reported profit of'
    summaryParts.push(
      `The most recent accounts (${formatFY(latest.financialYear)}, filing ${latest.sourceId}) report revenue of ${formatInr(latest.revenueInr)} and ${profitWord} ${formatInr(latest.profitInr)}.`,
    )
  } else {
    summaryParts.push('No accounts filings are available in the loaded dataset to summarize.')
  }

  if (model.missingAccountsYearsCount > 0) {
    summaryParts.push(
      `${model.missingAccountsYearsCount} year${model.missingAccountsYearsCount === 1 ? ' has' : 's have'} no accounts filing in this source and ${model.missingAccountsYearsCount === 1 ? 'is' : 'are'} shown as unknown gaps rather than zero.`,
    )
  }
  if (model.disputedYearsCount > 0) {
    summaryParts.push(
      `${model.disputedYearsCount} year${model.disputedYearsCount === 1 ? ' has' : 's have'} conflicting accounts filings and ${model.disputedYearsCount === 1 ? 'remains' : 'remain'} marked disputed.`,
    )
  }

  return (
    <section className="report-section" aria-labelledby="overview-heading">
      <h2 id="overview-heading" className="section-heading">
        At a glance
      </h2>

      {latest ? (
        <div className="metrics-row">
          <div className={`metric-block ${latest.status === 'suspicious' ? 'is-warning' : ''}`}>
            <div className="metric-label">Latest reported revenue</div>
            <div className="metric-value tabular">{formatInr(latest.revenueInr)}</div>
            <div className="metric-sub tabular">
              {formatFY(latest.financialYear)} · Filed {formatDate(latest.filed)} (
              <span className="id-ref">{latest.sourceId}</span>)
            </div>
          </div>

          <div
            className={`metric-block ${
              latest.profitInr < 0
                ? 'is-negative'
                : latest.status === 'suspicious'
                  ? 'is-warning'
                  : ''
            }`}
          >
            <div className="metric-label">
              {latest.profitInr < 0 ? 'Latest reported loss' : 'Latest reported profit'}
            </div>
            <div className={`metric-value tabular ${latest.profitInr < 0 ? 'is-negative' : ''}`}>
              {formatInr(latest.profitInr)}
            </div>
            <div className="metric-sub tabular">
              {formatFY(latest.financialYear)} ·{' '}
              {latest.status === 'revised' ? 'Revised accounts' : 'As reported'}
            </div>
          </div>

          <div className={`metric-block ${unresolvedCount > 0 ? 'is-warning' : ''}`}>
            <div className="metric-label">Data quality status</div>
            <div className="metric-value tabular">
              {unresolvedCount > 0 ? `${unresolvedCount} alert${unresolvedCount === 1 ? '' : 's'}` : 'Clear'}
            </div>
            <div className="metric-sub">
              {model.resolvedAccountsYearsCount} of {model.years.length} FYs with resolved accounts
            </div>
          </div>
        </div>
      ) : null}

      <p className="overview-narrative">{summaryParts.join(' ')}</p>

      {unresolvedCount > 0 ? (
        <div className="alert-banner">
          This source contains <strong>{unresolvedCount}</strong> unresolved data quality{' '}
          {unresolvedCount === 1 ? 'observation' : 'observations'} (missing, disputed, sequence, or
          suspicious figures). Figures are shown as reported and are not silently corrected.{' '}
          <a href="#data-quality">Review data quality report</a>
        </div>
      ) : null}
    </section>
  )
}

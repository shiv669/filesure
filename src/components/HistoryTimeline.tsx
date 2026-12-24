import { useState } from 'react'
import { formatDate, formatFY, formatInr } from '../domain/format.ts'
import type { NonAccountsFilingRecord, StoryViewModel, YearStatus } from '../domain/types.ts'

interface HistoryTimelineProps {
  model: StoryViewModel
}

const INITIAL_YEARS_SHOWN = 12

function statusText(status: YearStatus): string {
  switch (status) {
    case 'reported':
      return 'Reported'
    case 'revised':
      return 'Revised accounts'
    case 'missing':
      return 'No accounts'
    case 'disputed':
      return 'Disputed'
    case 'suspicious':
      return 'Questionable figure'
  }
}

function describeEvent(ev: NonAccountsFilingRecord): string {
  switch (ev.kind) {
    case 'incorporation':
      return ev.capitalInr !== null
        ? `Incorporation · Capital ${formatInr(ev.capitalInr)}${ev.directors.length ? ` · Directors: ${ev.directors.join(', ')}` : ''}`
        : `Incorporation${ev.directors.length ? ` · Directors: ${ev.directors.join(', ')}` : ''}`
    case 'annual_return':
      return ev.shareholders !== null
        ? `Annual return · ${ev.shareholders} shareholder${ev.shareholders === 1 ? '' : 's'}`
        : 'Annual return'
    case 'share_allotment':
      return `Share allotment${ev.shares !== null ? ` · ${ev.shares.toLocaleString('en-IN')} shares` : ''}${ev.raisedInr !== null ? ` · Raised ${formatInr(ev.raisedInr)}` : ''}`
    case 'loan_registered':
      return `Loan registered · ${ev.lender} · ${formatInr(ev.amountInr)}`
    case 'loan_repaid':
      return `Loan repaid record · ${ev.lender} · ${formatInr(ev.amountInr)}`
    case 'director_left':
      return `Director left · ${ev.name}`
    case 'director_joined':
      return `Director joined · ${ev.name}`
    case 'unknown':
      return `${ev.form} (unrecognized form)`
  }
}

export function HistoryTimeline({ model }: HistoryTimelineProps) {
  const [expanded, setExpanded] = useState(false)
  const hasMore = model.years.length > INITIAL_YEARS_SHOWN
  const visibleYears =
    hasMore && !expanded ? model.years.slice(0, INITIAL_YEARS_SHOWN) : model.years

  return (
    <section className="report-section" id="history" aria-labelledby="history-heading">
      <h2 id="history-heading" className="section-heading">
        Company history by financial year
      </h2>
      <p className="section-lead">
        Accounts and annual returns are grouped by the April–March financial year they describe.
        Each event below also shows its actual calendar filing date.
      </p>

      {model.years.length === 0 ? (
        <div className="empty-state">No timeline entries available in this dataset.</div>
      ) : (
        <>
          <ol className="timeline-list">
            {visibleYears.map((year) => (
              <li
                key={year.financialYear}
                className={`timeline-item ${year.status === 'missing' ? 'is-missing' : ''}`}
              >
                <div className="timeline-fy-col">
                  <h3 className="timeline-fy tabular">{formatFY(year.financialYear)}</h3>
                  <span className={`status-text ${year.status}`}>{statusText(year.status)}</span>
                </div>

                <div className="timeline-body">
                  {year.accounts ? (
                    <div className="timeline-figures tabular">
                      <span>
                        Revenue: <strong>{formatInr(year.accounts.revenueInr)}</strong>
                      </span>
                      <span className={year.accounts.profitInr < 0 ? 'neg' : ''}>
                        {year.accounts.profitInr < 0 ? 'Loss' : 'Profit'}:{' '}
                        <strong>{formatInr(year.accounts.profitInr)}</strong>
                      </span>
                    </div>
                  ) : null}

                  {year.status === 'missing' ? (
                    <p className="timeline-summary">
                      No accounts filing is present in this source for{' '}
                      {formatFY(year.financialYear)}. Shown as unknown, not zero.
                    </p>
                  ) : year.status === 'disputed' ? (
                    <p className="timeline-summary">
                      Conflicting accounts filings exist for {formatFY(year.financialYear)}; no
                      single figure is treated as settled.
                    </p>
                  ) : year.status === 'suspicious' ? (
                    <p className="timeline-summary">
                      Reported figures show an extreme swing compared with adjacent years and
                      should be verified against the original filing.
                    </p>
                  ) : year.status === 'revised' ? (
                    <p className="timeline-summary">
                      Revised accounts supersede the earlier filing for this year.
                    </p>
                  ) : null}

                  {year.events.length > 0 ? (
                    <ul className="timeline-events">
                      {year.events.map((ev) => (
                        <li key={`${ev.id}-${ev.sourceIndex}`}>
                          <span className="event-date tabular">Filed {formatDate(ev.filed)}</span>
                          <span>{describeEvent(ev)}</span>
                          <span className="id-ref">({ev.id})</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  {year.accounts ||
                  year.supersededAccounts.length > 0 ||
                  year.disputedAccounts.length > 0 ? (
                    <details className="evidence-details">
                      <summary>Technical evidence</summary>
                      <div className="evidence-body">
                        {year.accounts ? (
                          <p>
                            Selected accounts <span className="id-ref">{year.accounts.id}</span> ·
                            Filed {formatDate(year.accounts.filed)} (raw:{' '}
                            <span className="id-ref">{year.accounts.rawFiled}</span>) · Raw unit:{' '}
                            <strong>{year.accounts.rawUnit}</strong> ({year.accounts.rawRevenue}{' '}
                            revenue, {year.accounts.rawProfit} profit).
                            {year.accounts.note ? ` Note: "${year.accounts.note}".` : ''}
                          </p>
                        ) : null}

                        {year.supersededAccounts.map((orig) => (
                          <p key={`sup-${orig.id}`}>
                            Superseded original <span className="id-ref">{orig.id}</span> · Filed{' '}
                            {formatDate(orig.filed)} · {formatInr(orig.revenueInr)} revenue,{' '}
                            {formatInr(orig.profitInr)} profit ({orig.rawRevenue} /{' '}
                            {orig.rawProfit} {orig.rawUnit}).
                          </p>
                        ))}

                        {year.disputedAccounts.map((disp) => (
                          <p key={`disp-${disp.id}-${disp.sourceIndices.join('-')}`}>
                            Conflicting entry <span className="id-ref">{disp.id}</span> · Filed{' '}
                            {formatDate(disp.filed)} · {formatInr(disp.revenueInr)} revenue,{' '}
                            {formatInr(disp.profitInr)} profit ({disp.rawRevenue} /{' '}
                            {disp.rawProfit} {disp.rawUnit}).
                          </p>
                        ))}
                      </div>
                    </details>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>

          {hasMore ? (
            <div style={{ marginTop: '1rem' }}>
              <button type="button" className="btn" onClick={() => setExpanded((prev) => !prev)}>
                {expanded ? 'Show fewer years' : `Show all ${model.years.length} financial years`}
              </button>
            </div>
          ) : null}
        </>
      )}
    </section>
  )
}

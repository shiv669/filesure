import { formatFY } from '../domain/format.ts'
import type { DataIssue, StoryViewModel } from '../domain/types.ts'

interface DataQualityReportProps {
  model: StoryViewModel
}

function IssueCard({ issue }: { issue: DataIssue }) {
  return (
    <article
      className={`issue-item ${
        issue.severity === 'critical'
          ? 'is-critical'
          : issue.severity === 'warning'
            ? 'is-warning'
            : 'is-info'
      }`}
    >
      <div className="issue-head">
        <h4 className="issue-title">{issue.title}</h4>
        <span className="id-ref">
          {issue.financialYear ? `${formatFY(issue.financialYear)} · ` : ''}
          {issue.sourceIds.length > 0 ? issue.sourceIds.join(', ') : 'No filing ID'}
        </span>
      </div>
      <dl className="issue-grid">
        <dt>What was reported</dt>
        <dd>{issue.observed}</dd>
        <dt>How we handled it</dt>
        <dd>{issue.actionTaken}</dd>
        <dt>What stays uncertain</dt>
        <dd>{issue.uncertainty}</dd>
      </dl>
    </article>
  )
}

export function DataQualityReport({ model }: DataQualityReportProps) {
  const unresolved = model.issues.filter(
    (issue) => issue.severity === 'critical' || issue.severity === 'warning',
  )
  const resolved = model.issues.filter((issue) => issue.severity === 'info')

  return (
    <section className="report-section" id="data-quality" aria-labelledby="dq-heading">
      <h2 id="dq-heading" className="section-heading">
        What we found in the data
      </h2>
      <p className="section-lead">
        Resolved normalization steps are separated from unresolved source inconsistencies. No
        suspicious figure is silently rewritten, and missing data is never assumed to be zero.
      </p>

      {model.issues.length === 0 ? (
        <div className="empty-state">No data quality issues or normalization adjustments found.</div>
      ) : (
        <>
          {unresolved.length > 0 ? (
            <div className="issues-group">
              <h3 className="issues-group-title">
                Unresolved source inconsistencies ({unresolved.length})
              </h3>
              {unresolved.map((issue) => (
                <IssueCard key={issue.id} issue={issue} />
              ))}
            </div>
          ) : null}

          {resolved.length > 0 ? (
            <div className="issues-group">
              <h3 className="issues-group-title">
                Resolved processing notes ({resolved.length})
              </h3>
              {resolved.map((issue) => (
                <IssueCard key={issue.id} issue={issue} />
              ))}
            </div>
          ) : null}
        </>
      )}
    </section>
  )
}

import { useRef } from 'react'
import { formatDate, formatFY } from '../domain/format.ts'
import type { StoryViewModel } from '../domain/types.ts'

interface ReportHeaderProps {
  model: StoryViewModel
  sourceLabel: string
  isDemo: boolean
  importFeedback: { kind: 'info' | 'warning' | 'error'; message: string } | null
  onUploadFile: (file: File) => void
  onResetDemo: () => void
}

export function ReportHeader({
  model,
  sourceLabel,
  isDemo,
  importFeedback,
  onUploadFile,
  onResetDemo,
}: ReportHeaderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) {
      onUploadFile(file)
    }
    event.target.value = ''
  }

  return (
    <header className="report-header">
      <div className="header-top">
        <div style={{ minWidth: 0 }}>
          <div className="brand-row">
            <span className="brand-label">FileSure Filings Report</span>
            {model.sourceNote ? <span className="source-notice">{model.sourceNote}</span> : null}
          </div>
          <h1 className="company-name">{model.company}</h1>
          <div className="header-meta">
            {model.incorporationDate ? (
              <span>
                Incorporated: <strong className="tabular">{formatDate(model.incorporationDate)}</strong>
              </span>
            ) : null}
            {model.fyRange ? (
              <span>
                Period:{' '}
                <strong className="tabular">
                  {formatFY(model.fyRange.start)} – {formatFY(model.fyRange.end)}
                </strong>
              </span>
            ) : (
              <span>Period: <strong>No filings loaded</strong></span>
            )}
            <span>
              Source: <strong>{sourceLabel}</strong> ({model.totalRawRecords} raw records,{' '}
              {model.distinctFilingIds} distinct IDs)
            </span>
          </div>
        </div>

        <div className="import-bar" role="group" aria-label="Dataset controls">
          <input
            ref={fileInputRef}
            id="json-upload-input"
            className="file-input-hidden"
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
          />
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => fileInputRef.current?.click()}
          >
            Import JSON
          </button>
          {!isDemo ? (
            <button type="button" className="btn" onClick={onResetDemo}>
              Reset to demo
            </button>
          ) : null}
        </div>
      </div>

      {importFeedback ? (
        <div
          className={`import-feedback ${
            importFeedback.kind === 'error'
              ? 'is-error'
              : importFeedback.kind === 'warning'
                ? 'is-warning'
                : ''
          }`}
          role="status"
          aria-live="polite"
        >
          {importFeedback.message}
        </div>
      ) : null}
    </header>
  )
}

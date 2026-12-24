import { useMemo, useState } from 'react'
import defaultFixture from './data/filings.json'
import { DataQualityReport } from './components/DataQualityReport.tsx'
import { FinancialCharts } from './components/FinancialCharts.tsx'
import { HistoryTimeline } from './components/HistoryTimeline.tsx'
import { OverviewSection } from './components/OverviewSection.tsx'
import { ReportHeader } from './components/ReportHeader.tsx'
import { buildStoryViewModel } from './domain/story.ts'
import type { StoryViewModel } from './domain/types.ts'

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024

interface ImportFeedback {
  kind: 'info' | 'warning' | 'error'
  message: string
}

export default function App() {
  const defaultModel = useMemo(() => buildStoryViewModel(defaultFixture), [])

  const [model, setModel] = useState<StoryViewModel>(defaultModel)
  const [sourceLabel, setSourceLabel] = useState('Bundled demo JSON')
  const [isDemo, setIsDemo] = useState(true)
  const [importFeedback, setImportFeedback] = useState<ImportFeedback | null>(null)

  const handleUploadFile = async (file: File) => {
    if (file.size === 0) {
      setImportFeedback({
        kind: 'error',
        message: `"${file.name}" is empty. Retained the previous valid report.`,
      })
      return
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      setImportFeedback({
        kind: 'error',
        message: `"${file.name}" exceeds the 5 MB local import limit. Retained the previous valid report.`,
      })
      return
    }

    let parsedJson: unknown
    try {
      const text = await file.text()
      parsedJson = JSON.parse(text)
    } catch {
      setImportFeedback({
        kind: 'error',
        message: `Could not parse "${file.name}" as valid JSON. Retained the previous valid report.`,
      })
      return
    }

    const nextModel = buildStoryViewModel(parsedJson)
    if (!nextModel.ok) {
      setImportFeedback({
        kind: 'error',
        message: `${nextModel.error ?? 'Invalid filings structure.'} Retained the previous valid report.`,
      })
      return
    }

    setModel(nextModel)
    setSourceLabel(file.name)
    setIsDemo(false)

    if (nextModel.rejectedCount > 0) {
      setImportFeedback({
        kind: 'warning',
        message: `Loaded "${file.name}" with ${nextModel.canonicalRecordCount} canonical record(s); ${nextModel.rejectedCount} invalid record(s) were rejected and listed below.`,
      })
    } else if (nextModel.totalRawRecords === 0) {
      setImportFeedback({
        kind: 'warning',
        message: `Loaded "${file.name}", which contains zero filings.`,
      })
    } else {
      setImportFeedback({
        kind: 'info',
        message: `Loaded "${file.name}" locally (${nextModel.totalRawRecords} raw records). No data was uploaded to any server.`,
      })
    }
  }

  const handleResetDemo = () => {
    setModel(defaultModel)
    setSourceLabel('Bundled demo JSON')
    setIsDemo(true)
    setImportFeedback({
      kind: 'info',
      message: 'Restored the bundled demo dataset.',
    })
  }

  return (
    <div className="page-shell">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      <ReportHeader
        model={model}
        sourceLabel={sourceLabel}
        isDemo={isDemo}
        importFeedback={importFeedback}
        onUploadFile={handleUploadFile}
        onResetDemo={handleResetDemo}
      />

      <main id="main-content">
        <OverviewSection model={model} />
        <FinancialCharts model={model} />
        <HistoryTimeline model={model} />
        <DataQualityReport model={model} />
      </main>

      <footer className="report-footer">
        <p>
          Generated deterministically in your browser from raw filing records. Uploaded JSON files
          never leave your device.
        </p>
      </footer>
    </div>
  )
}

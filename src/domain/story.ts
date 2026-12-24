import { formatDate, formatInr } from './format.ts'
import { formatStartYearAsFY, parseFilingsPayload, parseFinancialYear } from './parse.ts'
import { reconcileFilings } from './reconcile.ts'
import type {
  DataIssue,
  NonAccountsFilingRecord,
  NormalizedAccounts,
  StoryViewModel,
  YearStatus,
  YearStory,
} from './types.ts'

const MAX_SPAN_YEARS = 50

function fyStartYear(fy: string): number {
  return parseFinancialYear(fy)?.startYear ?? 0
}

function summarizeEvents(events: NonAccountsFilingRecord[]): string {
  if (events.length === 0) return ''
  const parts: string[] = []
  for (const ev of events) {
    switch (ev.kind) {
      case 'incorporation':
        parts.push(
          ev.capitalInr !== null
            ? `Incorporated on ${formatDate(ev.filed)} with capital ${formatInr(ev.capitalInr)}.`
            : `Incorporated on ${formatDate(ev.filed)}.`,
        )
        break
      case 'annual_return':
        parts.push(
          ev.shareholders !== null
            ? `Annual return recorded ${ev.shareholders} shareholder${ev.shareholders === 1 ? '' : 's'}.`
            : 'Annual return filed.',
        )
        break
      case 'share_allotment':
        parts.push(
          ev.raisedInr !== null
            ? `Share allotment raised ${formatInr(ev.raisedInr)}.`
            : 'Share allotment filed.',
        )
        break
      case 'loan_registered':
        parts.push(`Loan registered with ${ev.lender} (${formatInr(ev.amountInr)}, filed ${formatDate(ev.filed)}).`)
        break
      case 'loan_repaid':
        parts.push(`Loan repaid record for ${ev.lender} (${formatInr(ev.amountInr)}, filed ${formatDate(ev.filed)}).`)
        break
      case 'director_left':
        parts.push(`${ev.name} left as director (${formatDate(ev.filed)}).`)
        break
      case 'director_joined':
        parts.push(`${ev.name} joined as director (${formatDate(ev.filed)}).`)
        break
      case 'unknown':
        parts.push(`${ev.form} filed on ${formatDate(ev.filed)}.`)
        break
    }
  }
  return parts.join(' ')
}

function buildYearNarrative(year: YearStory): string {
  const parts: string[] = []
  if (year.status === 'disputed') {
    parts.push(
      `Multiple conflicting accounts filings exist for FY ${year.financialYear}; no single figure is treated as settled.`,
    )
  } else if (year.status === 'missing' || year.accounts === null) {
    parts.push(`No accounts filing is present in this source for FY ${year.financialYear}.`)
  } else {
    const rev = formatInr(year.accounts.revenueInr)
    const prof = formatInr(year.accounts.profitInr)
    const profitWord = year.accounts.profitInr < 0 ? 'reported loss' : 'reported profit'
    const revisionTag = year.accounts.isRevised ? ' (revised)' : ''
    parts.push(`Reported revenue ${rev} and ${profitWord} ${prof}${revisionTag}.`)
    if (year.status === 'suspicious') {
      parts.push('This figure shows an extreme swing compared with adjacent years and should be checked against the source.')
    }
  }

  const eventText = summarizeEvents(year.events)
  if (eventText) parts.push(eventText)
  return parts.join(' ')
}

export function buildStoryViewModel(input: unknown): StoryViewModel {
  const parsed = parseFilingsPayload(input)
  if (!parsed.ok) {
    return {
      ok: false,
      error: parsed.error,
      company: parsed.company,
      sourceNote: parsed.sourceNote,
      incorporationDate: null,
      totalRawRecords: parsed.totalRawRecords,
      distinctFilingIds: 0,
      canonicalRecordCount: 0,
      rejectedCount: parsed.rejectedRecords.length,
      fyRange: null,
      observedYearsCount: 0,
      resolvedAccountsYearsCount: 0,
      missingAccountsYearsCount: 0,
      disputedYearsCount: 0,
      gapYearsTruncated: false,
      latestReported: null,
      years: [],
      issues: parsed.issues,
      rejectedRecords: parsed.rejectedRecords,
      loanChecks: [],
      decisions: [],
    }
  }

  const reconciled = reconcileFilings(parsed.records)
  const issues: DataIssue[] = [...parsed.issues, ...reconciled.issues]

  // Distinct IDs from valid parsed records (including any conflicting IDs).
  const distinctIds = new Set(parsed.records.map((r) => r.id))
  const incorporationDates = reconciled.canonicalRecords
    .filter((r) => r.kind === 'incorporation')
    .map((r) => r.filed)
    .sort()
  const incorporationDate = incorporationDates[0] ?? null

  // Gather all observed FYs.
  const observedFYSet = new Set<string>([
    ...reconciled.accountsByYear.keys(),
    ...reconciled.eventsByYear.keys(),
    ...reconciled.conflictingAccountYears,
  ])

  const observedFYs = [...observedFYSet].sort((a, b) => fyStartYear(a) - fyStartYear(b))

  if (observedFYs.length === 0) {
    return {
      ok: true,
      company: parsed.company,
      sourceNote: parsed.sourceNote,
      incorporationDate,
      totalRawRecords: parsed.totalRawRecords,
      distinctFilingIds: distinctIds.size,
      canonicalRecordCount: reconciled.canonicalRecords.length,
      rejectedCount: parsed.rejectedRecords.length,
      fyRange: null,
      observedYearsCount: 0,
      resolvedAccountsYearsCount: 0,
      missingAccountsYearsCount: 0,
      disputedYearsCount: 0,
      gapYearsTruncated: false,
      latestReported: null,
      years: [],
      issues,
      rejectedRecords: parsed.rejectedRecords,
      loanChecks: reconciled.loanChecks,
      decisions: reconciled.decisions,
    }
  }

  const firstStart = fyStartYear(observedFYs[0])
  const lastStart = fyStartYear(observedFYs[observedFYs.length - 1])
  const span = lastStart - firstStart + 1

  let allFYs: string[]
  let gapYearsTruncated = false

  if (span <= MAX_SPAN_YEARS) {
    allFYs = []
    for (let y = firstStart; y <= lastStart; y++) {
      allFYs.push(formatStartYearAsFY(y))
    }
  } else {
    gapYearsTruncated = true
    allFYs = observedFYs
    issues.push({
      id: `gap_years_truncated:${observedFYs[0]}:${observedFYs[observedFYs.length - 1]}`,
      kind: 'gap_years_truncated',
      severity: 'warning',
      financialYear: null,
      sourceIds: [],
      sourceIndices: [],
      title: 'Financial year gap expansion capped',
      observed: `The span from FY ${observedFYs[0]} to FY ${observedFYs[observedFYs.length - 1]} covers ${span} years, exceeding the ${MAX_SPAN_YEARS}-year expansion limit.`,
      actionTaken: 'Displayed only observed financial years without generating intermediate blank gap years.',
      uncertainty: 'Check for extreme or mis-entered financial years in the source file.',
    })
  }

  const years: YearStory[] = allFYs.map((fy) => {
    const isDisputed = reconciled.conflictingAccountYears.has(fy)
    const selected: NormalizedAccounts | null = isDisputed
      ? null
      : (reconciled.selectedAccountsByYear.get(fy) ?? null)
    const superseded = isDisputed ? [] : (reconciled.supersededAccountsByYear.get(fy) ?? [])
    const disputed = isDisputed ? (reconciled.accountsByYear.get(fy) ?? []) : []
    const events = reconciled.eventsByYear.get(fy) ?? []

    let status: YearStatus
    if (isDisputed) {
      status = 'disputed'
    } else if (selected === null) {
      status = 'missing'
    } else if (selected.isRevised) {
      status = 'revised'
    } else {
      status = 'reported'
    }

    if (status === 'missing') {
      issues.push({
        id: `missing_accounts_year:${fy}`,
        kind: 'missing_accounts_year',
        severity: 'warning',
        financialYear: fy,
        sourceIds: events.map((e) => e.id).sort(),
        sourceIndices: events.map((e) => e.sourceIndex).sort((a, b) => a - b),
        title: `No accounts filing for FY ${fy}`,
        observed: `No accounts record is present in the source for FY ${fy}.`,
        actionTaken: 'Preserved FY as an explicit gap (unknown), not zero.',
        uncertainty: 'Absence in this source does not prove non-filing or legal noncompliance.',
      })
    }

    const sourceIds = [
      ...(selected ? [selected.id] : []),
      ...superseded.map((s) => s.id),
      ...disputed.map((d) => d.id),
      ...events.map((e) => e.id),
    ].sort()

    return {
      financialYear: fy,
      status,
      accounts: selected,
      supersededAccounts: superseded,
      disputedAccounts: disputed,
      events,
      revenueYoY: null,
      profitYoY: null,
      summary: '',
      issueIds: [],
      sourceIds: [...new Set(sourceIds)],
    }
  })

  // Anomaly detection pass 1: V-shaped collapse-and-rebound (flags ONLY the middle year).
  const vShapedMiddleYears = new Set<string>()
  for (let i = 1; i < years.length - 1; i++) {
    const prev = years[i - 1]
    const curr = years[i]
    const next = years[i + 1]
    if (!prev.accounts || !curr.accounts || !next.accounts) continue
    if (fyStartYear(curr.financialYear) !== fyStartYear(prev.financialYear) + 1) continue
    if (fyStartYear(next.financialYear) !== fyStartYear(curr.financialYear) + 1) continue

    const prevRev = prev.accounts.revenueInr
    const currRev = curr.accounts.revenueInr
    const nextRev = next.accounts.revenueInr
    const revVShape =
      prevRev > 0 && currRev > 0 && nextRev > 0 && currRev / prevRev <= 0.2 && nextRev / currRev >= 5

    const prevProf = prev.accounts.profitInr
    const currProf = curr.accounts.profitInr
    const nextProf = next.accounts.profitInr
    const profVShape =
      prevProf > 0 &&
      currProf > 0 &&
      nextProf > 0 &&
      currProf / prevProf <= 0.2 &&
      nextProf / currProf >= 5

    if (revVShape || profVShape) {
      curr.status = 'suspicious'
      vShapedMiddleYears.add(curr.financialYear)
      const dropPct = (((currRev - prevRev) / prevRev) * 100).toFixed(1)
      const reboundPct = (((nextRev - currRev) / currRev) * 100).toFixed(1)
      issues.push({
        id: `suspicious_figure:${curr.financialYear}:${curr.accounts.id}`,
        kind: 'suspicious_figure',
        severity: 'critical',
        financialYear: curr.financialYear,
        sourceIds: [curr.accounts.id],
        sourceIndices: curr.accounts.sourceIndices,
        title: `Suspicious FY ${curr.financialYear} dip and rebound`,
        observed: `Reported revenue in ${curr.accounts.id} (${formatInr(currRev)}) fell ${dropPct}% from FY ${prev.financialYear} (${formatInr(prevRev)}, ${prev.accounts.id}) and rebounded +${reboundPct}% to FY ${next.financialYear} (${formatInr(nextRev)}, ${next.accounts.id}).${profVShape ? ' Profit shows a matching drop-and-rebound.' : ''}`,
        actionTaken: 'Preserved the reported values unchanged and marked this middle year as questionable without flagging the following recovery as a separate error.',
        uncertainty: 'A unit mismatch (e.g., lakhs vs crores) or reporting error is possible but cannot be assumed or corrected from this source alone.',
      })
    }
  }

  // Anomaly detection pass 2: standalone extreme changes (skipping transitions leaving a V-shaped outlier).
  for (let i = 1; i < years.length; i++) {
    const prev = years[i - 1]
    const curr = years[i]
    if (!prev.accounts || !curr.accounts) continue
    if (fyStartYear(curr.financialYear) !== fyStartYear(prev.financialYear) + 1) continue
    if (vShapedMiddleYears.has(prev.financialYear) || vShapedMiddleYears.has(curr.financialYear)) {
      continue
    }

    const prevRev = prev.accounts.revenueInr
    const currRev = curr.accounts.revenueInr
    if (prevRev > 0 && currRev > 0) {
      const ratio = currRev / prevRev
      if (ratio <= 0.1 || ratio >= 20) {
        curr.status = 'suspicious'
        issues.push({
          id: `suspicious_figure:${curr.financialYear}:${curr.accounts.id}`,
          kind: 'suspicious_figure',
          severity: 'warning',
          financialYear: curr.financialYear,
          sourceIds: [curr.accounts.id],
          sourceIndices: curr.accounts.sourceIndices,
          title: `Extreme revenue change in FY ${curr.financialYear}`,
          observed: `Reported revenue changed from ${formatInr(prevRev)} (FY ${prev.financialYear}) to ${formatInr(currRev)} (FY ${curr.financialYear}).`,
          actionTaken: 'Preserved the reported value unchanged and flagged it for verification.',
          uncertainty: 'Could reflect a genuine business change or a unit/reporting error.',
        })
      }
    }
  }

  // YoY comparisons (only across adjacent comparable years; no profit % across zero or loss).
  for (let i = 1; i < years.length; i++) {
    const prev = years[i - 1]
    const curr = years[i]
    if (!prev.accounts || !curr.accounts) continue
    if (fyStartYear(curr.financialYear) !== fyStartYear(prev.financialYear) + 1) continue

    const prevRev = prev.accounts.revenueInr
    const currRev = curr.accounts.revenueInr
    if (prevRev > 0) {
      curr.revenueYoY = (currRev - prevRev) / prevRev
    }

    const prevProf = prev.accounts.profitInr
    const currProf = curr.accounts.profitInr
    if (prevProf > 0) {
      curr.profitYoY = (currProf - prevProf) / prevProf
    }
  }

  // Attach issue IDs and build deterministic narratives.
  for (const year of years) {
    year.issueIds = issues
      .filter((issue) => issue.financialYear === year.financialYear)
      .map((issue) => issue.id)
    year.summary = buildYearNarrative(year)
  }

  const resolvedAccountsYears = years.filter((y) => y.accounts !== null)
  const latestYear =
    resolvedAccountsYears.length > 0
      ? resolvedAccountsYears[resolvedAccountsYears.length - 1]
      : null

  return {
    ok: true,
    company: parsed.company,
    sourceNote: parsed.sourceNote,
    incorporationDate,
    totalRawRecords: parsed.totalRawRecords,
    distinctFilingIds: distinctIds.size,
    canonicalRecordCount: reconciled.canonicalRecords.length,
    rejectedCount: parsed.rejectedRecords.length,
    fyRange: {
      start: observedFYs[0],
      end: observedFYs[observedFYs.length - 1],
    },
    observedYearsCount: observedFYs.length,
    resolvedAccountsYearsCount: resolvedAccountsYears.length,
    missingAccountsYearsCount: years.filter((y) => y.status === 'missing').length,
    disputedYearsCount: years.filter((y) => y.status === 'disputed').length,
    gapYearsTruncated,
    latestReported:
      latestYear && latestYear.accounts
        ? {
            financialYear: latestYear.financialYear,
            revenueInr: latestYear.accounts.revenueInr,
            profitInr: latestYear.accounts.profitInr,
            sourceId: latestYear.accounts.id,
            filed: latestYear.accounts.filed,
            status: latestYear.status,
          }
        : null,
    years,
    issues,
    rejectedRecords: parsed.rejectedRecords,
    loanChecks: reconciled.loanChecks,
    decisions: reconciled.decisions,
  }
}

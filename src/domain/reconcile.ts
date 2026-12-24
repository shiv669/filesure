import { parseFinancialYear } from './parse.ts'
import type {
  DataIssue,
  LoanCheck,
  NonAccountsFilingRecord,
  NormalizedAccounts,
  ParsedAccountsRecord,
  ParsedFilingRecord,
  ParsedLoanRegisteredRecord,
  ParsedLoanRepaidRecord,
  ReconcileResult,
  ReconciliationDecision,
} from './types.ts'

interface LoanGroup {
  lender: string
  amountInr: number
  registered: ParsedLoanRegisteredRecord[]
  repaid: ParsedLoanRepaidRecord[]
}

function fyStartYear(fy: string): number {
  return parseFinancialYear(fy)?.startYear ?? 0
}

function compareByFiledThenId(
  a: { filed: string; id: string },
  b: { filed: string; id: string },
): number {
  if (a.filed !== b.filed) return a.filed < b.filed ? -1 : 1
  if (a.id !== b.id) return a.id < b.id ? -1 : 1
  return 0
}

function semanticFingerprint(record: ParsedFilingRecord): string {
  const base = {
    id: record.id,
    kind: record.kind,
    form: record.form,
    filed: record.filed,
    explicitFinancialYear: record.explicitFinancialYear,
    financialYear: record.financialYear,
  }

  switch (record.kind) {
    case 'accounts':
      return JSON.stringify({
        ...base,
        revenueInr: record.revenueInr,
        profitInr: record.profitInr,
        note: record.note ?? null,
      })
    case 'incorporation':
      return JSON.stringify({
        ...base,
        directors: [...record.directors].sort(),
        capitalInr: record.capitalInr,
      })
    case 'annual_return':
      return JSON.stringify({ ...base, shareholders: record.shareholders })
    case 'share_allotment':
      return JSON.stringify({ ...base, shares: record.shares, raisedInr: record.raisedInr })
    case 'loan_registered':
      return JSON.stringify({
        ...base,
        lender: record.lender.toLowerCase().trim(),
        amountInr: record.amountInr,
      })
    case 'loan_repaid':
      return JSON.stringify({
        ...base,
        lender: record.lender.toLowerCase().trim(),
        amountInr: record.amountInr,
      })
    case 'director_left':
      return JSON.stringify({ ...base, name: record.name })
    case 'director_joined':
      return JSON.stringify({ ...base, name: record.name })
    case 'unknown':
      return JSON.stringify(base)
  }
}

function toNormalizedAccounts(
  record: ParsedAccountsRecord,
  isRevised: boolean,
  sourceIndices: number[],
  rawRecords: unknown[],
): NormalizedAccounts {
  return {
    id: record.id,
    filed: record.filed,
    rawFiled: record.rawFiled,
    financialYear: record.financialYear,
    rawUnit: record.rawUnit,
    rawRevenue: record.rawRevenue,
    rawProfit: record.rawProfit,
    revenueInr: record.revenueInr,
    profitInr: record.profitInr,
    revenueHasFraction: record.revenueHasFraction,
    profitHasFraction: record.profitHasFraction,
    note: record.note,
    isRevised,
    sourceIndices: [...sourceIndices].sort((a, b) => a - b),
    rawRecords,
  }
}

function accountsPayloadKey(a: NormalizedAccounts): string {
  return `${a.revenueInr}|${a.profitInr}`
}

export function reconcileFilings(parsedRecords: ParsedFilingRecord[]): ReconcileResult {
  const issues: DataIssue[] = []
  const decisions: ReconciliationDecision[] = []
  const canonicalRecords: ParsedFilingRecord[] = []
  const accountsByYear = new Map<string, NormalizedAccounts[]>()
  const eventsByYear = new Map<string, NonAccountsFilingRecord[]>()
  const conflictingAccountYears = new Set<string>()
  const supersededAccountsByYear = new Map<string, NormalizedAccounts[]>()
  const selectedAccountsByYear = new Map<string, NormalizedAccounts>()

  // 1. Group by ID and deduplicate deterministically (independent of array order).
  const byId = new Map<string, ParsedFilingRecord[]>()
  for (const record of parsedRecords) {
    const group = byId.get(record.id) ?? []
    group.push(record)
    byId.set(record.id, group)
  }

  const sortedIds = [...byId.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
  const duplicateMetaById = new Map<string, { indices: number[]; rawRecords: unknown[] }>()

  for (const id of sortedIds) {
    const group = byId.get(id)!
    const fingerprints = new Set(group.map(semanticFingerprint))

    if (fingerprints.size === 1) {
      const representative = [...group].sort((a, b) => {
        if (a.dateFormat !== b.dateFormat) return a.dateFormat === 'iso' ? -1 : 1
        return a.sourceIndex - b.sourceIndex
      })[0]

      const indices = group.map((g) => g.sourceIndex).sort((a, b) => a - b)
      const rawRecords = [...group]
        .sort((a, b) => a.sourceIndex - b.sourceIndex)
        .map((g) => g.rawRecord)

      duplicateMetaById.set(id, { indices, rawRecords })
      canonicalRecords.push(representative)

      if (group.length > 1) {
        issues.push({
          id: `duplicate_removed:${id}`,
          kind: 'duplicate_removed',
          severity: 'info',
          financialYear: representative.financialYear,
          sourceIds: [id],
          sourceIndices: indices,
          title: 'Duplicate filing deduplicated',
          observed: `Filing ID ${id} appeared ${group.length} times with identical normalized values.`,
          actionTaken: 'Collapsed duplicates into one canonical filing and preserved all original source records.',
          uncertainty: 'No semantic conflict found across the duplicate entries.',
        })
        decisions.push({
          kind: 'deduplicated',
          financialYear: representative.financialYear,
          sourceIds: [id],
          selectedId: id,
          reason: `Collapsed ${group.length} semantically identical occurrences of ${id}.`,
        })
      }
    } else {
      const indices = group.map((g) => g.sourceIndex).sort((a, b) => a - b)
      const affectedYears = [...new Set(group.map((g) => g.financialYear))].sort()

      for (const r of group) {
        if (r.kind === 'accounts') {
          conflictingAccountYears.add(r.financialYear)
          const list = accountsByYear.get(r.financialYear) ?? []
          list.push(toNormalizedAccounts(r, false, [r.sourceIndex], [r.rawRecord]))
          accountsByYear.set(r.financialYear, list)
        }
      }

      issues.push({
        id: `duplicate_conflict:${id}`,
        kind: 'duplicate_conflict',
        severity: 'critical',
        financialYear: affectedYears.length === 1 ? affectedYears[0] : null,
        sourceIds: [id],
        sourceIndices: indices,
        title: 'Conflicting duplicate filing ID',
        observed: `Filing ID ${id} appeared ${group.length} times with incompatible normalized data.`,
        actionTaken: 'Refused to merge or select one version arbitrarily; flagged affected year(s) as disputed.',
        uncertainty: 'Manual review of the source filings is required to establish which entry is authoritative.',
      })
      decisions.push({
        kind: 'duplicate_conflict',
        financialYear: affectedYears.length === 1 ? affectedYears[0] : null,
        sourceIds: [id],
        selectedId: null,
        reason: `Filing ID ${id} has ${fingerprints.size} conflicting payloads.`,
      })
    }
  }

  // 2. Partition canonical records into Accounts vs Events.
  const canonicalAccountsByYear = new Map<string, ParsedAccountsRecord[]>()

  for (const record of canonicalRecords) {
    if (record.kind === 'accounts') {
      const list = canonicalAccountsByYear.get(record.financialYear) ?? []
      list.push(record)
      canonicalAccountsByYear.set(record.financialYear, list)
    } else {
      const list = eventsByYear.get(record.financialYear) ?? []
      list.push(record)
      eventsByYear.set(record.financialYear, list)
    }
  }

  for (const [fy, list] of eventsByYear.entries()) {
    eventsByYear.set(fy, [...list].sort(compareByFiledThenId))
  }

  // 3. Reconcile Accounts per FY (order-independent).
  const sortedAccountYears = [...canonicalAccountsByYear.keys()].sort(
    (a, b) => fyStartYear(a) - fyStartYear(b),
  )

  for (const fy of sortedAccountYears) {
    const records = [...canonicalAccountsByYear.get(fy)!].sort(compareByFiledThenId)
    const normalized = records.map((r) => {
      const meta = duplicateMetaById.get(r.id) ?? {
        indices: [r.sourceIndex],
        rawRecords: [r.rawRecord],
      }
      return toNormalizedAccounts(r, false, meta.indices, meta.rawRecords)
    })

    if (conflictingAccountYears.has(fy)) {
      const existing = accountsByYear.get(fy) ?? []
      accountsByYear.set(
        fy,
        [...existing, ...normalized].sort(compareByFiledThenId),
      )
      continue
    }

    accountsByYear.set(fy, normalized)

    if (records.length === 1) {
      selectedAccountsByYear.set(fy, normalized[0])
      continue
    }

    const revised = records.filter((r) => r.isExplicitRevision)
    const unrevised = records.filter((r) => !r.isExplicitRevision)
    const allIds = records.map((r) => r.id).sort()
    const allIndices = normalized.flatMap((n) => n.sourceIndices).sort((a, b) => a - b)

    const hasClearRevision =
      revised.length === 1 &&
      unrevised.length >= 1 &&
      unrevised.every((orig) => revised[0].filed > orig.filed)

    if (hasClearRevision) {
      const revRecord = revised[0]
      const revMeta = duplicateMetaById.get(revRecord.id) ?? {
        indices: [revRecord.sourceIndex],
        rawRecords: [revRecord.rawRecord],
      }
      const selected = toNormalizedAccounts(revRecord, true, revMeta.indices, revMeta.rawRecords)
      const superseded = unrevised
        .sort(compareByFiledThenId)
        .map((orig) => {
          const meta = duplicateMetaById.get(orig.id) ?? {
            indices: [orig.sourceIndex],
            rawRecords: [orig.rawRecord],
          }
          return toNormalizedAccounts(orig, false, meta.indices, meta.rawRecords)
        })

      selectedAccountsByYear.set(fy, selected)
      supersededAccountsByYear.set(fy, superseded)

      const origIds = superseded.map((s) => s.id).join(', ')
      issues.push({
        id: `revision_applied:${fy}:${allIds.join(',')}`,
        kind: 'revision_applied',
        severity: 'info',
        financialYear: fy,
        sourceIds: allIds,
        sourceIndices: allIndices,
        title: `Revised accounts applied for FY ${fy}`,
        observed: `Filing ${revRecord.id} (filed ${revRecord.filed}) is explicitly marked as revised after ${origIds}.`,
        actionTaken: `Selected ${revRecord.id} as the reported figure for FY ${fy} and retained ${origIds} in revision history.`,
        uncertainty: 'Original filing values remain accessible in the audit trail for comparison.',
      })
      decisions.push({
        kind: 'revision_selected',
        financialYear: fy,
        sourceIds: allIds,
        selectedId: revRecord.id,
        reason: `Explicitly revised filing ${revRecord.id} (${revRecord.filed}) supersedes earlier unrevised filing(s) ${origIds}.`,
      })
    } else {
      conflictingAccountYears.add(fy)
      const uniquePayloads = new Set(normalized.map(accountsPayloadKey)).size
      issues.push({
        id: `accounts_conflict:${fy}:${allIds.join(',')}`,
        kind: 'accounts_conflict',
        severity: 'critical',
        financialYear: fy,
        sourceIds: allIds,
        sourceIndices: allIndices,
        title: `Conflicting accounts filings for FY ${fy}`,
        observed: `Found ${records.length} accounts filings (${allIds.join(', ')}) for FY ${fy} (${uniquePayloads} distinct value pair(s)) without a single later explicit revision.`,
        actionTaken: `Marked FY ${fy} as disputed and avoided presenting a single figure as settled.`,
        uncertainty: 'Cannot determine which accounts filing is authoritative without an explicit revision trail.',
      })
      decisions.push({
        kind: 'accounts_conflict',
        financialYear: fy,
        sourceIds: allIds,
        selectedId: null,
        reason: `Multiple accounts filings for FY ${fy} lack an unambiguous later explicit revision.`,
      })
    }
  }

  // 4. Match loans by normalized lender + amount (order-independent, flags ambiguous multi-loan groups).
  const loanGroups = new Map<string, LoanGroup>()

  for (const record of canonicalRecords) {
    if (record.kind === 'loan_registered') {
      const key = `${record.lender.toLowerCase().trim()}::${record.amountInr}`
      const group: LoanGroup = loanGroups.get(key) ?? {
        lender: record.lender,
        amountInr: record.amountInr,
        registered: [],
        repaid: [],
      }
      group.registered.push(record)
      loanGroups.set(key, group)
    } else if (record.kind === 'loan_repaid') {
      const key = `${record.lender.toLowerCase().trim()}::${record.amountInr}`
      const group: LoanGroup = loanGroups.get(key) ?? {
        lender: record.lender,
        amountInr: record.amountInr,
        registered: [],
        repaid: [],
      }
      group.repaid.push(record)
      loanGroups.set(key, group)
    }
  }

  const loanChecks: LoanCheck[] = []
  const sortedLoanKeys = [...loanGroups.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))

  for (const key of sortedLoanKeys) {
    const group = loanGroups.get(key)!
    const registered: ParsedLoanRegisteredRecord[] = [...group.registered].sort(compareByFiledThenId)
    const repaid: ParsedLoanRepaidRecord[] = [...group.repaid].sort(compareByFiledThenId)
    const regIds = registered.map((r) => r.id)
    const repIds = repaid.map((r) => r.id)
    const allIds = [...regIds, ...repIds].sort()
    const allIndices = [...registered, ...repaid].map((r) => r.sourceIndex).sort((a, b) => a - b)

    if (registered.length > 1 || repaid.length > 1) {
      const explanation = `Multiple loan records share lender "${group.lender}" and amount INR ${group.amountInr} (${registered.length} registered, ${repaid.length} repaid). They cannot be paired unambiguously without a loan identifier.`
      loanChecks.push({
        lender: group.lender,
        amountInr: group.amountInr,
        registeredIds: regIds,
        repaidIds: repIds,
        registeredDates: registered.map((r) => r.filed),
        repaidDates: repaid.map((r) => r.filed),
        status: 'ambiguous',
        explanation,
      })
      issues.push({
        id: `loan_match_ambiguous:${allIds.join(',')}`,
        kind: 'loan_match_ambiguous',
        severity: 'warning',
        financialYear: null,
        sourceIds: allIds,
        sourceIndices: allIndices,
        title: 'Ambiguous loan matching',
        observed: explanation,
        actionTaken: 'Kept all loan events separate without assuming which registration matches which repayment.',
        uncertainty: 'Without unique loan reference numbers, repayment status and chronology cannot be confirmed.',
      })
      decisions.push({
        kind: 'loan_ambiguous',
        financialYear: null,
        sourceIds: allIds,
        selectedId: null,
        reason: explanation,
      })
    } else if (registered.length === 1 && repaid.length === 0) {
      loanChecks.push({
        lender: group.lender,
        amountInr: group.amountInr,
        registeredIds: regIds,
        repaidIds: [],
        registeredDates: [registered[0].filed],
        repaidDates: [],
        status: 'registered_only',
        explanation: `Loan registration ${regIds[0]} (${registered[0].filed}) has no matching repayment record in this source.`,
      })
    } else if (registered.length === 0 && repaid.length === 1) {
      const explanation = `Loan repayment ${repIds[0]} (${repaid[0].filed}) has no matching registration record in this source.`
      loanChecks.push({
        lender: group.lender,
        amountInr: group.amountInr,
        registeredIds: [],
        repaidIds: repIds,
        registeredDates: [],
        repaidDates: [repaid[0].filed],
        status: 'repaid_without_registration',
        explanation,
      })
      issues.push({
        id: `invalid_sequence:loan_no_reg:${repIds[0]}`,
        kind: 'invalid_sequence',
        severity: 'warning',
        financialYear: repaid[0].financialYear,
        sourceIds: allIds,
        sourceIndices: allIndices,
        title: 'Loan repayment without registration record',
        observed: explanation,
        actionTaken: 'Retained the repayment event as reported without inventing a prior loan registration.',
        uncertainty: 'The loan may predate this filing sample or omit a matching registration record.',
      })
    } else if (registered.length === 1 && repaid.length === 1) {
      const reg = registered[0]
      const rep = repaid[0]
      if (rep.filed < reg.filed) {
        const explanation = `Repayment ${rep.id} (filed ${rep.filed}) is dated before matching registration ${reg.id} (filed ${reg.filed}) for lender "${group.lender}".`
        loanChecks.push({
          lender: group.lender,
          amountInr: group.amountInr,
          registeredIds: regIds,
          repaidIds: repIds,
          registeredDates: [reg.filed],
          repaidDates: [rep.filed],
          status: 'invalid_sequence',
          explanation,
        })
        issues.push({
          id: `invalid_sequence:loan:${allIds.join(',')}`,
          kind: 'invalid_sequence',
          severity: 'critical',
          financialYear: rep.financialYear === reg.financialYear ? rep.financialYear : null,
          sourceIds: allIds,
          sourceIndices: allIndices,
          title: 'Loan repayment predates registration',
          observed: explanation,
          actionTaken: 'Flagged the date conflict without modifying either date or declaring the loan open or repaid.',
          uncertainty: 'Filing dates may be swapped, misdated, or refer to separate facilities with the same lender and amount.',
        })
        decisions.push({
          kind: 'loan_invalid_sequence',
          financialYear: rep.financialYear === reg.financialYear ? rep.financialYear : null,
          sourceIds: allIds,
          selectedId: null,
          reason: explanation,
        })
      } else {
        loanChecks.push({
          lender: group.lender,
          amountInr: group.amountInr,
          registeredIds: regIds,
          repaidIds: repIds,
          registeredDates: [reg.filed],
          repaidDates: [rep.filed],
          status: 'chronological',
          explanation: `Repayment ${rep.id} (${rep.filed}) follows registration ${reg.id} (${reg.filed}).`,
        })
        decisions.push({
          kind: 'loan_matched',
          financialYear: null,
          sourceIds: allIds,
          selectedId: null,
          reason: `Matched registration ${reg.id} with chronologically subsequent repayment ${rep.id}.`,
        })
      }
    }
  }

  return {
    canonicalRecords,
    accountsByYear,
    eventsByYear,
    conflictingAccountYears,
    supersededAccountsByYear,
    selectedAccountsByYear,
    loanChecks,
    decisions,
    issues,
  }
}

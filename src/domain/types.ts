export type CurrencyUnit = 'rupees' | 'lakhs' | 'crores'

export type FilingKind =
  | 'incorporation'
  | 'accounts'
  | 'annual_return'
  | 'share_allotment'
  | 'loan_registered'
  | 'loan_repaid'
  | 'director_left'
  | 'director_joined'
  | 'unknown'

export type IssueSeverity = 'info' | 'warning' | 'critical'

export type IssueKind =
  | 'date_format_normalized'
  | 'duplicate_removed'
  | 'duplicate_conflict'
  | 'record_rejected'
  | 'revision_applied'
  | 'accounts_conflict'
  | 'missing_accounts_year'
  | 'gap_years_truncated'
  | 'invalid_sequence'
  | 'loan_match_ambiguous'
  | 'suspicious_figure'
  | 'unknown_form'
  | 'fractional_inr'

export type YearStatus =
  | 'reported'
  | 'revised'
  | 'missing'
  | 'disputed'
  | 'suspicious'

export type DateFormatDetected = 'iso' | 'dmy'

export interface DataIssue {
  id: string
  kind: IssueKind
  severity: IssueSeverity
  financialYear: string | null
  sourceIds: string[]
  sourceIndices: number[]
  title: string
  observed: string
  actionTaken: string
  uncertainty: string
}

export interface RejectedRecord {
  sourceIndex: number
  id: string | null
  reason: string
  rawRecord: unknown
}

export interface ParsedSourceBase {
  id: string
  form: string
  filed: string
  rawFiled: string
  dateFormat: DateFormatDetected
  explicitFinancialYear: string | null
  financialYear: string
  sourceIndex: number
  rawRecord: unknown
}

export interface ParsedAccountsRecord extends ParsedSourceBase {
  kind: 'accounts'
  form: 'Accounts'
  rawUnit: CurrencyUnit
  rawRevenue: number
  rawProfit: number
  revenueInr: number
  profitInr: number
  revenueHasFraction: boolean
  profitHasFraction: boolean
  note?: string
  isExplicitRevision: boolean
}

export interface ParsedIncorporationRecord extends ParsedSourceBase {
  kind: 'incorporation'
  form: 'Incorporation'
  directors: string[]
  capitalInr: number | null
}

export interface ParsedAnnualReturnRecord extends ParsedSourceBase {
  kind: 'annual_return'
  form: 'Annual return'
  shareholders: number | null
}

export interface ParsedShareAllotmentRecord extends ParsedSourceBase {
  kind: 'share_allotment'
  form: 'Share allotment'
  shares: number | null
  raisedInr: number | null
}

export interface ParsedLoanRegisteredRecord extends ParsedSourceBase {
  kind: 'loan_registered'
  form: 'Loan registered'
  lender: string
  amountInr: number
}

export interface ParsedLoanRepaidRecord extends ParsedSourceBase {
  kind: 'loan_repaid'
  form: 'Loan repaid'
  lender: string
  amountInr: number
}

export interface ParsedDirectorLeftRecord extends ParsedSourceBase {
  kind: 'director_left'
  form: 'Director left'
  name: string
}

export interface ParsedDirectorJoinedRecord extends ParsedSourceBase {
  kind: 'director_joined'
  form: 'Director joined'
  name: string
}

export interface ParsedGenericRecord extends ParsedSourceBase {
  kind: 'unknown'
}

export type ParsedFilingRecord =
  | ParsedAccountsRecord
  | ParsedIncorporationRecord
  | ParsedAnnualReturnRecord
  | ParsedShareAllotmentRecord
  | ParsedLoanRegisteredRecord
  | ParsedLoanRepaidRecord
  | ParsedDirectorLeftRecord
  | ParsedDirectorJoinedRecord
  | ParsedGenericRecord

export type NonAccountsFilingRecord = Exclude<ParsedFilingRecord, ParsedAccountsRecord>

export interface ParseResult {
  ok: boolean
  error?: string
  company: string
  sourceNote: string | null
  totalRawRecords: number
  records: ParsedFilingRecord[]
  rejectedRecords: RejectedRecord[]
  issues: DataIssue[]
}

export interface ReconciliationDecision {
  kind:
    | 'deduplicated'
    | 'duplicate_conflict'
    | 'revision_selected'
    | 'accounts_conflict'
    | 'loan_matched'
    | 'loan_invalid_sequence'
    | 'loan_ambiguous'
  financialYear: string | null
  sourceIds: string[]
  selectedId: string | null
  reason: string
}

export interface NormalizedAccounts {
  id: string
  filed: string
  rawFiled: string
  financialYear: string
  rawUnit: CurrencyUnit
  rawRevenue: number
  rawProfit: number
  revenueInr: number
  profitInr: number
  revenueHasFraction: boolean
  profitHasFraction: boolean
  note?: string
  isRevised: boolean
  sourceIndices: number[]
  rawRecords: unknown[]
}

export interface LoanCheck {
  lender: string
  amountInr: number
  registeredIds: string[]
  repaidIds: string[]
  registeredDates: string[]
  repaidDates: string[]
  status:
    | 'registered_only'
    | 'repaid_without_registration'
    | 'chronological'
    | 'invalid_sequence'
    | 'ambiguous'
  explanation: string
}

export interface ReconcileResult {
  canonicalRecords: ParsedFilingRecord[]
  accountsByYear: Map<string, NormalizedAccounts[]>
  eventsByYear: Map<string, NonAccountsFilingRecord[]>
  conflictingAccountYears: Set<string>
  supersededAccountsByYear: Map<string, NormalizedAccounts[]>
  selectedAccountsByYear: Map<string, NormalizedAccounts>
  loanChecks: LoanCheck[]
  decisions: ReconciliationDecision[]
  issues: DataIssue[]
}

export interface YearStory {
  financialYear: string
  status: YearStatus
  accounts: NormalizedAccounts | null
  supersededAccounts: NormalizedAccounts[]
  disputedAccounts: NormalizedAccounts[]
  events: NonAccountsFilingRecord[]
  revenueYoY: number | null
  profitYoY: number | null
  summary: string
  issueIds: string[]
  sourceIds: string[]
}

export interface LatestReportedSummary {
  financialYear: string
  revenueInr: number
  profitInr: number
  sourceId: string
  filed: string
  status: YearStatus
}

export interface StoryViewModel {
  ok: boolean
  error?: string
  company: string
  sourceNote: string | null
  incorporationDate: string | null
  totalRawRecords: number
  distinctFilingIds: number
  canonicalRecordCount: number
  rejectedCount: number
  fyRange: { start: string; end: string } | null
  observedYearsCount: number
  resolvedAccountsYearsCount: number
  missingAccountsYearsCount: number
  disputedYearsCount: number
  gapYearsTruncated: boolean
  latestReported: LatestReportedSummary | null
  years: YearStory[]
  issues: DataIssue[]
  rejectedRecords: RejectedRecord[]
  loanChecks: LoanCheck[]
  decisions: ReconciliationDecision[]
}

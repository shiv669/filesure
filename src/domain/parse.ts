import type {
  CurrencyUnit,
  DataIssue,
  DateFormatDetected,
  ParseResult,
  ParsedAccountsRecord,
  ParsedAnnualReturnRecord,
  ParsedDirectorJoinedRecord,
  ParsedDirectorLeftRecord,
  ParsedFilingRecord,
  ParsedGenericRecord,
  ParsedIncorporationRecord,
  ParsedLoanRegisteredRecord,
  ParsedLoanRepaidRecord,
  ParsedShareAllotmentRecord,
  RejectedRecord,
} from './types.ts'

const UNIT_EXPONENT: Record<CurrencyUnit, number> = {
  rupees: 0,
  lakhs: 5,
  crores: 7,
}

const KNOWN_UNITS = new Set<string>(['rupees', 'lakhs', 'crores'])

const MIN_VALID_YEAR = 1800
const MAX_VALID_YEAR = 2200

export interface NormalizedDateResult {
  iso: string
  format: DateFormatDetected
  year: number
  month: number
  day: number
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

function daysInMonth(year: number, month: number): number {
  switch (month) {
    case 2:
      return isLeapYear(year) ? 29 : 28
    case 4:
    case 6:
    case 9:
    case 11:
      return 30
    default:
      return 31
  }
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n)
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < MIN_VALID_YEAR || year > MAX_VALID_YEAR) return false
  if (month < 1 || month > 12) return false
  if (day < 1 || day > daysInMonth(year, month)) return false
  return true
}

/**
 * Strictly parses YYYY-MM-DD or DD/MM/YYYY without relying on JS Date timezone parsing.
 */
export function parseFilingDate(raw: unknown): NormalizedDateResult | null {
  if (typeof raw !== 'string') return null
  const value = raw.trim()

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (isoMatch) {
    const year = Number(isoMatch[1])
    const month = Number(isoMatch[2])
    const day = Number(isoMatch[3])
    if (!isValidCalendarDate(year, month, day)) return null
    return {
      iso: `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`,
      format: 'iso',
      year,
      month,
      day,
    }
  }

  const dmyMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value)
  if (dmyMatch) {
    const day = Number(dmyMatch[1])
    const month = Number(dmyMatch[2])
    const year = Number(dmyMatch[3])
    if (!isValidCalendarDate(year, month, day)) return null
    return {
      iso: `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`,
      format: 'dmy',
      year,
      month,
      day,
    }
  }

  return null
}

/**
 * Converts a normalized calendar date to its Indian April-March financial year label (e.g. "2024-25").
 */
export function dateToIndianFY(date: NormalizedDateResult): string {
  const startYear = date.month >= 4 ? date.year : date.year - 1
  const endShort = (startYear + 1) % 100
  return `${startYear}-${pad2(endShort)}`
}

/**
 * Validates Indian FY string format "YYYY-YY" where YY === (YYYY + 1) % 100.
 */
export function parseFinancialYear(raw: unknown): { label: string; startYear: number } | null {
  if (typeof raw !== 'string') return null
  const value = raw.trim()
  const match = /^(\d{4})-(\d{2})$/.exec(value)
  if (!match) return null
  const startYear = Number(match[1])
  const endShort = Number(match[2])
  if (startYear < MIN_VALID_YEAR || startYear > MAX_VALID_YEAR) return null
  if (endShort !== (startYear + 1) % 100) return null
  return { label: `${startYear}-${pad2(endShort)}`, startYear }
}

/**
 * Formats a start year (e.g. 2024) as "2024-25".
 */
export function formatStartYearAsFY(startYear: number): string {
  return `${startYear}-${pad2((startYear + 1) % 100)}`
}

/**
 * Scales a finite number to INR by exact base-10 decimal shifting so IEEE-754
 * multiplication noise (e.g. 19.83 * 100000 = 1982999.9999999998) is eliminated
 * while legitimate fractional INR amounts (e.g. 1.234567 lakhs = 123456.7 INR)
 * are preserved without silent rounding.
 */
export function scaleToInr(
  raw: number,
  unit: CurrencyUnit,
): { ok: true; value: number; hasFraction: boolean } | { ok: false; reason: string } {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return { ok: false, reason: 'Amount must be a finite number.' }
  }

  if (raw === 0) {
    return { ok: true, value: 0, hasFraction: false }
  }

  const shift = UNIT_EXPONENT[unit]
  const rawStr = raw.toString()
  const isNegative = rawStr.startsWith('-')
  const unsigned = isNegative ? rawStr.slice(1) : rawStr

  const [mantissaPart, expPart] = unsigned.toLowerCase().split('e')
  const expOffset = expPart ? Number(expPart) : 0
  const dotIdx = mantissaPart.indexOf('.')
  const digitsRaw =
    dotIdx === -1
      ? mantissaPart
      : mantissaPart.slice(0, dotIdx) + mantissaPart.slice(dotIdx + 1)
  const fracLen = dotIdx === -1 ? 0 : mantissaPart.length - dotIdx - 1

  const netShift = shift + expOffset - fracLen
  const trimmedDigits = digitsRaw.replace(/^0+/, '') || '0'
  if (trimmedDigits === '0') {
    return { ok: true, value: 0, hasFraction: false }
  }

  let decimalStr: string
  let hasFraction = false

  if (netShift >= 0) {
    decimalStr = trimmedDigits + '0'.repeat(netShift)
    hasFraction = false
  } else {
    const splitPos = trimmedDigits.length + netShift
    if (splitPos > 0) {
      const intPart = trimmedDigits.slice(0, splitPos)
      const fracPart = trimmedDigits.slice(splitPos).replace(/0+$/, '')
      if (fracPart.length > 0) {
        decimalStr = `${intPart}.${fracPart}`
        hasFraction = true
      } else {
        decimalStr = intPart
      }
    } else {
      const fracPart = ('0'.repeat(-splitPos) + trimmedDigits).replace(/0+$/, '')
      decimalStr = `0.${fracPart}`
      hasFraction = true
    }
  }

  const signedStr = isNegative ? `-${decimalStr}` : decimalStr
  const value = Number(signedStr)

  if (!Number.isFinite(value)) {
    return { ok: false, reason: 'Scaled INR value is not finite.' }
  }

  if (!hasFraction && !Number.isSafeInteger(value)) {
    return { ok: false, reason: 'Scaled INR integer exceeds safe integer precision.' }
  }

  if (hasFraction && Math.abs(Math.trunc(value)) > Number.MAX_SAFE_INTEGER) {
    return { ok: false, reason: 'Scaled INR value exceeds safe numeric range.' }
  }

  return { ok: true, value, hasFraction }
}

/**
 * Only recognizes explicit positive revision markers.
 * Negated notes such as "Not revised", "Unrevised", or "No revision" return false.
 */
export function isExplicitRevisionNote(note: unknown): boolean {
  if (typeof note !== 'string') return false
  const cleaned = note.trim().replace(/\s+/g, ' ')
  if (cleaned.length === 0) return false

  if (/\b(not|no|non|un|never)\s+revis(ed|ion)\b/i.test(cleaned)) return false
  if (/\b(not|no|non|un|never)\s+(amended|restated)\b/i.test(cleaned)) return false
  if (/\bunrevised\b/i.test(cleaned)) return false

  return (
    /^(revised|revision|restated|amended)(\b|[:\-–—])/i.test(cleaned) ||
    /\b(revised|restated|amended)\s+(accounts|filing|statement|figures|return)\b/i.test(cleaned)
  )
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseCurrencyUnit(value: unknown): CurrencyUnit | null {
  if (typeof value !== 'string' || !KNOWN_UNITS.has(value)) return null
  if (value === 'rupees' || value === 'lakhs' || value === 'crores') return value
  return null
}

function parseOptionalNonNegativeSafeInt(value: unknown): number | null {
  if (value === undefined || value === null) return null
  if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isSafeInteger(value) || value < 0) {
    return null
  }
  return value
}

function parseOptionalFiniteAmount(value: unknown): number | null {
  if (value === undefined || value === null) return null
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  if (Math.abs(Math.trunc(value)) > Number.MAX_SAFE_INTEGER) return null
  return value
}

function parseSingleRecord(raw: unknown, sourceIndex: number): {
  record?: ParsedFilingRecord
  rejected?: RejectedRecord
  issues: DataIssue[]
} {
  const issues: DataIssue[] = []

  if (!isPlainObject(raw)) {
    return {
      rejected: {
        sourceIndex,
        id: null,
        reason: 'Filing entry is not a JSON object.',
        rawRecord: raw,
      },
      issues,
    }
  }

  const rawId = raw.id
  if (typeof rawId !== 'string' || rawId.trim().length === 0) {
    return {
      rejected: {
        sourceIndex,
        id: null,
        reason: 'Missing or invalid filing id.',
        rawRecord: raw,
      },
      issues,
    }
  }
  const id = rawId.trim()

  const rawForm = raw.form
  if (typeof rawForm !== 'string' || rawForm.trim().length === 0) {
    return {
      rejected: {
        sourceIndex,
        id,
        reason: 'Missing or invalid form type.',
        rawRecord: raw,
      },
      issues,
    }
  }
  const form = rawForm.trim()

  const parsedDate = parseFilingDate(raw.filed)
  if (!parsedDate) {
    return {
      rejected: {
        sourceIndex,
        id,
        reason: `Invalid filing date: ${String(raw.filed)}.`,
        rawRecord: raw,
      },
      issues,
    }
  }

  let explicitFinancialYear: string | null = null
  if (raw.financial_year !== undefined && raw.financial_year !== null) {
    const parsedFY = parseFinancialYear(raw.financial_year)
    if (!parsedFY) {
      return {
        rejected: {
          sourceIndex,
          id,
          reason: `Malformed financial_year: ${String(raw.financial_year)}.`,
          rawRecord: raw,
        },
        issues,
      }
    }
    explicitFinancialYear = parsedFY.label
  }

  const financialYear = explicitFinancialYear ?? dateToIndianFY(parsedDate)

  if (parsedDate.format === 'dmy') {
    issues.push({
      id: `date_format_normalized:${id}:${sourceIndex}`,
      kind: 'date_format_normalized',
      severity: 'info',
      financialYear,
      sourceIds: [id],
      sourceIndices: [sourceIndex],
      title: 'Date format normalized',
      observed: `Filing ${id} used DD/MM/YYYY date "${String(raw.filed)}".`,
      actionTaken: `Normalized to ISO date "${parsedDate.iso}" with calendar validation.`,
      uncertainty: 'No date ambiguity detected for this calendar date.',
    })
  }

  const base = {
    id,
    filed: parsedDate.iso,
    rawFiled: String(raw.filed),
    dateFormat: parsedDate.format,
    explicitFinancialYear,
    financialYear,
    sourceIndex,
    rawRecord: raw,
  }

  if (form === 'Accounts') {
    if (!explicitFinancialYear) {
      return {
        rejected: {
          sourceIndex,
          id,
          reason: 'Accounts filing is missing financial_year.',
          rawRecord: raw,
        },
        issues,
      }
    }

    const rawUnit = parseCurrencyUnit(raw.unit)
    if (rawUnit === null) {
      return {
        rejected: {
          sourceIndex,
          id,
          reason: `Unsupported currency unit: ${String(raw.unit)}.`,
          rawRecord: raw,
        },
        issues,
      }
    }

    if (typeof raw.revenue !== 'number' || !Number.isFinite(raw.revenue)) {
      return {
        rejected: {
          sourceIndex,
          id,
          reason: 'Accounts revenue must be a finite number.',
          rawRecord: raw,
        },
        issues,
      }
    }
    if (raw.revenue < 0) {
      return {
        rejected: {
          sourceIndex,
          id,
          reason: `Accounts revenue cannot be negative (${raw.revenue}).`,
          rawRecord: raw,
        },
        issues,
      }
    }

    if (typeof raw.profit !== 'number' || !Number.isFinite(raw.profit)) {
      return {
        rejected: {
          sourceIndex,
          id,
          reason: 'Accounts profit must be a finite number.',
          rawRecord: raw,
        },
        issues,
      }
    }

    const revScaled = scaleToInr(raw.revenue, rawUnit)
    if (!revScaled.ok) {
      return {
        rejected: { sourceIndex, id, reason: `Revenue: ${revScaled.reason}`, rawRecord: raw },
        issues,
      }
    }

    const profitScaled = scaleToInr(raw.profit, rawUnit)
    if (!profitScaled.ok) {
      return {
        rejected: { sourceIndex, id, reason: `Profit: ${profitScaled.reason}`, rawRecord: raw },
        issues,
      }
    }

    const note = typeof raw.note === 'string' && raw.note.trim().length > 0 ? raw.note.trim() : undefined
    const record: ParsedAccountsRecord = {
      ...base,
      kind: 'accounts',
      form: 'Accounts',
      rawUnit,
      rawRevenue: raw.revenue,
      rawProfit: raw.profit,
      revenueInr: revScaled.value,
      profitInr: profitScaled.value,
      revenueHasFraction: revScaled.hasFraction,
      profitHasFraction: profitScaled.hasFraction,
      note,
      isExplicitRevision: isExplicitRevisionNote(note),
    }

    if (revScaled.hasFraction || profitScaled.hasFraction) {
      issues.push({
        id: `fractional_inr:${id}:${sourceIndex}`,
        kind: 'fractional_inr',
        severity: 'info',
        financialYear,
        sourceIds: [id],
        sourceIndices: [sourceIndex],
        title: 'Fractional INR amount preserved',
        observed: `Filing ${id} scales to a non-integer INR amount (revenue: ${revScaled.value}, profit: ${profitScaled.value}).`,
        actionTaken: 'Preserved the exact decimal-shifted amount without silently rounding to whole rupees.',
        uncertainty: 'Verify whether fractional rupees represent paise or rounding in the original filing.',
      })
    }

    return { record, issues }
  }

  if (form === 'Incorporation') {
    const directors = Array.isArray(raw.directors)
      ? raw.directors.filter((d): d is string => typeof d === 'string' && d.trim().length > 0).map((d) => d.trim())
      : []
    const record: ParsedIncorporationRecord = {
      ...base,
      kind: 'incorporation',
      form: 'Incorporation',
      directors,
      capitalInr: parseOptionalFiniteAmount(raw.capital_inr),
    }
    return { record, issues }
  }

  if (form === 'Annual return') {
    const record: ParsedAnnualReturnRecord = {
      ...base,
      kind: 'annual_return',
      form: 'Annual return',
      shareholders: parseOptionalNonNegativeSafeInt(raw.shareholders),
    }
    return { record, issues }
  }

  if (form === 'Share allotment') {
    const record: ParsedShareAllotmentRecord = {
      ...base,
      kind: 'share_allotment',
      form: 'Share allotment',
      shares: parseOptionalNonNegativeSafeInt(raw.shares),
      raisedInr: parseOptionalFiniteAmount(raw.raised_inr),
    }
    return { record, issues }
  }

  if (form === 'Loan registered') {
    const lender = typeof raw.lender === 'string' ? raw.lender.trim() : ''
    const amountInr = parseOptionalFiniteAmount(raw.amount_inr)
    if (!lender || amountInr === null || amountInr < 0) {
      return {
        rejected: {
          sourceIndex,
          id,
          reason: 'Loan registered filing requires lender and non-negative finite amount_inr.',
          rawRecord: raw,
        },
        issues,
      }
    }
    const record: ParsedLoanRegisteredRecord = {
      ...base,
      kind: 'loan_registered',
      form: 'Loan registered',
      lender,
      amountInr,
    }
    return { record, issues }
  }

  if (form === 'Loan repaid') {
    const lender = typeof raw.lender === 'string' ? raw.lender.trim() : ''
    const amountInr = parseOptionalFiniteAmount(raw.amount_inr)
    if (!lender || amountInr === null || amountInr < 0) {
      return {
        rejected: {
          sourceIndex,
          id,
          reason: 'Loan repaid filing requires lender and non-negative finite amount_inr.',
          rawRecord: raw,
        },
        issues,
      }
    }
    const record: ParsedLoanRepaidRecord = {
      ...base,
      kind: 'loan_repaid',
      form: 'Loan repaid',
      lender,
      amountInr,
    }
    return { record, issues }
  }

  if (form === 'Director left') {
    const name = typeof raw.name === 'string' ? raw.name.trim() : ''
    if (!name) {
      return {
        rejected: {
          sourceIndex,
          id,
          reason: 'Director left filing is missing director name.',
          rawRecord: raw,
        },
        issues,
      }
    }
    const record: ParsedDirectorLeftRecord = {
      ...base,
      kind: 'director_left',
      form: 'Director left',
      name,
    }
    return { record, issues }
  }

  if (form === 'Director joined') {
    const name = typeof raw.name === 'string' ? raw.name.trim() : ''
    if (!name) {
      return {
        rejected: {
          sourceIndex,
          id,
          reason: 'Director joined filing is missing director name.',
          rawRecord: raw,
        },
        issues,
      }
    }
    const record: ParsedDirectorJoinedRecord = {
      ...base,
      kind: 'director_joined',
      form: 'Director joined',
      name,
    }
    return { record, issues }
  }

  issues.push({
    id: `unknown_form:${id}:${sourceIndex}`,
    kind: 'unknown_form',
    severity: 'info',
    financialYear,
    sourceIds: [id],
    sourceIndices: [sourceIndex],
    title: 'Unknown filing form',
    observed: `Filing ${id} has unrecognized form "${form}".`,
    actionTaken: 'Kept as a generic timeline event using its validated date and financial year.',
    uncertainty: 'Domain-specific fields on this form are not interpreted.',
  })

  const record: ParsedGenericRecord = {
    ...base,
    kind: 'unknown',
    form,
  }
  return { record, issues }
}

export function parseFilingsPayload(input: unknown): ParseResult {
  if (!isPlainObject(input)) {
    return {
      ok: false,
      error: 'Root JSON must be an object containing a "filings" array.',
      company: '',
      sourceNote: null,
      totalRawRecords: 0,
      records: [],
      rejectedRecords: [],
      issues: [],
    }
  }

  if (!Array.isArray(input.filings)) {
    return {
      ok: false,
      error: 'Top-level "filings" field must be an array.',
      company: typeof input.company === 'string' ? input.company.trim() : '',
      sourceNote: typeof input.note === 'string' ? input.note.trim() : null,
      totalRawRecords: 0,
      records: [],
      rejectedRecords: [],
      issues: [],
    }
  }

  const company =
    typeof input.company === 'string' && input.company.trim().length > 0
      ? input.company.trim()
      : 'Unnamed company'
  const sourceNote =
    typeof input.note === 'string' && input.note.trim().length > 0 ? input.note.trim() : null

  const records: ParsedFilingRecord[] = []
  const rejectedRecords: RejectedRecord[] = []
  const issues: DataIssue[] = []

  input.filings.forEach((raw, index) => {
    const parsed = parseSingleRecord(raw, index)
    if (parsed.record) {
      records.push(parsed.record)
    }
    if (parsed.rejected) {
      rejectedRecords.push(parsed.rejected)
      issues.push({
        id: `record_rejected:${parsed.rejected.id ?? 'no_id'}:${index}`,
        kind: 'record_rejected',
        severity: 'warning',
        financialYear: null,
        sourceIds: parsed.rejected.id ? [parsed.rejected.id] : [],
        sourceIndices: [index],
        title: 'Record rejected during validation',
        observed: parsed.rejected.reason,
        actionTaken: 'Excluded this record from derived calculations while keeping valid records.',
        uncertainty: 'Original record is preserved in rejected records for manual inspection.',
      })
    }
    issues.push(...parsed.issues)
  })

  return {
    ok: true,
    company,
    sourceNote,
    totalRawRecords: input.filings.length,
    records,
    rejectedRecords,
    issues,
  }
}

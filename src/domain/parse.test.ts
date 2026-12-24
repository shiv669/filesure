import { describe, expect, it } from 'vitest'
import {
  dateToIndianFY,
  isExplicitRevisionNote,
  parseFilingDate,
  parseFilingsPayload,
  parseFinancialYear,
  scaleToInr,
} from './parse.ts'

describe('parseFilingDate', () => {
  it('parses valid ISO and DD/MM/YYYY dates strictly', () => {
    expect(parseFilingDate('2019-10-29')).toEqual({
      iso: '2019-10-29',
      format: 'iso',
      year: 2019,
      month: 10,
      day: 29,
    })
    expect(parseFilingDate('29/10/2019')).toEqual({
      iso: '2019-10-29',
      format: 'dmy',
      year: 2019,
      month: 10,
      day: 29,
    })
    expect(parseFilingDate('2024-02-29')?.iso).toBe('2024-02-29')
  })

  it('rejects impossible calendar dates and malformed strings', () => {
    expect(parseFilingDate('2023-02-29')).toBeNull()
    expect(parseFilingDate('31/02/2020')).toBeNull()
    expect(parseFilingDate('2021-13-01')).toBeNull()
    expect(parseFilingDate('2021-00-10')).toBeNull()
    expect(parseFilingDate('not-a-date')).toBeNull()
    expect(parseFilingDate('2021/10/29')).toBeNull()
  })
})

describe('dateToIndianFY and parseFinancialYear', () => {
  it('maps Indian April-March financial year boundaries accurately', () => {
    const mar31 = parseFilingDate('2025-03-31')!
    const apr01 = parseFilingDate('2025-04-01')!
    const jan01 = parseFilingDate('2020-01-01')!
    expect(dateToIndianFY(mar31)).toBe('2024-25')
    expect(dateToIndianFY(apr01)).toBe('2025-26')
    expect(dateToIndianFY(jan01)).toBe('2019-20')
  })

  it('validates FY label consistency', () => {
    expect(parseFinancialYear('2024-25')).toEqual({ label: '2024-25', startYear: 2024 })
    expect(parseFinancialYear('2024-26')).toBeNull()
    expect(parseFinancialYear('2024')).toBeNull()
  })
})

describe('scaleToInr', () => {
  it('avoids IEEE-754 floating point noise while preserving legitimate fractions', () => {
    expect(scaleToInr(19.83, 'lakhs')).toEqual({
      ok: true,
      value: 1983000,
      hasFraction: false,
    })
    expect(scaleToInr(6.38, 'crores')).toEqual({
      ok: true,
      value: 63800000,
      hasFraction: false,
    })
    expect(scaleToInr(1.234567, 'lakhs')).toEqual({
      ok: true,
      value: 123456.7,
      hasFraction: true,
    })
    expect(scaleToInr(0, 'crores')).toEqual({
      ok: true,
      value: 0,
      hasFraction: false,
    })
  })

  it('rejects non-finite and unsafe integer values', () => {
    expect(scaleToInr(Number.NaN, 'rupees').ok).toBe(false)
    expect(scaleToInr(Number.POSITIVE_INFINITY, 'lakhs').ok).toBe(false)
    expect(scaleToInr(1e15, 'crores').ok).toBe(false)
  })
})

describe('isExplicitRevisionNote', () => {
  it('recognizes explicit positive markers only', () => {
    expect(isExplicitRevisionNote('Revised')).toBe(true)
    expect(isExplicitRevisionNote('Revised accounts')).toBe(true)
    expect(isExplicitRevisionNote('Restated figures')).toBe(true)
    expect(isExplicitRevisionNote('Amended: minor correction')).toBe(true)
  })

  it('rejects negated and unrelated notes', () => {
    expect(isExplicitRevisionNote('Not revised')).toBe(false)
    expect(isExplicitRevisionNote('Unrevised')).toBe(false)
    expect(isExplicitRevisionNote('No revision required')).toBe(false)
    expect(isExplicitRevisionNote('Not amended')).toBe(false)
    expect(isExplicitRevisionNote('')).toBe(false)
    expect(isExplicitRevisionNote(undefined)).toBe(false)
  })
})

describe('parseFilingsPayload', () => {
  it('rejects malformed root payloads gracefully', () => {
    expect(parseFilingsPayload(null).ok).toBe(false)
    expect(parseFilingsPayload([]).ok).toBe(false)
    expect(parseFilingsPayload({ company: 'Acme', filings: 'bad' }).ok).toBe(false)
  })

  it('preserves valid records while isolating invalid ones', () => {
    const result = parseFilingsPayload({
      company: 'Test Co',
      filings: [
        {
          id: 'A1',
          form: 'Accounts',
          filed: '2024-10-01',
          financial_year: '2023-24',
          unit: 'lakhs',
          revenue: 10,
          profit: -2,
        },
        {
          id: 'BAD_REV',
          form: 'Accounts',
          filed: '2024-10-01',
          financial_year: '2023-24',
          unit: 'lakhs',
          revenue: -5,
          profit: 1,
        },
        {
          id: 'BAD_UNIT',
          form: 'Accounts',
          filed: '2024-10-01',
          financial_year: '2023-24',
          unit: 'dollars',
          revenue: 5,
          profit: 1,
        },
        {
          id: 'ZERO_OK',
          form: 'Accounts',
          filed: '2025-10-01',
          financial_year: '2024-25',
          unit: 'rupees',
          revenue: 0,
          profit: 0,
        },
        {
          id: 'UNK1',
          form: 'Custom certificate',
          filed: '2024-06-15',
          financial_year: null,
        },
      ],
    })

    expect(result.ok).toBe(true)
    expect(result.records).toHaveLength(3)
    expect(result.rejectedRecords).toHaveLength(2)

    const zeroRec = result.records.find((r) => r.id === 'ZERO_OK')
    expect(zeroRec?.kind).toBe('accounts')
    if (zeroRec?.kind === 'accounts') {
      expect(zeroRec.revenueInr).toBe(0)
      expect(zeroRec.profitInr).toBe(0)
    }

    expect(result.issues.some((i) => i.kind === 'unknown_form' && i.sourceIds.includes('UNK1'))).toBe(
      true,
    )
  })

  it('keeps unknown forms typed as kind "unknown" while known forms narrow strictly', () => {
    const result = parseFilingsPayload({
      company: 'Narrowing Co',
      filings: [
        {
          id: 'INC1',
          form: 'Incorporation',
          filed: '2020-05-01',
          financial_year: null,
          directors: ['Asha Verma'],
          capital_inr: 100000,
        },
        {
          id: 'GEN1',
          form: 'Custom audit note',
          filed: '2020-06-01',
          financial_year: null,
          revenue: 999999,
          profit: 111111,
        },
      ],
    })

    expect(result.ok).toBe(true)
    const inc = result.records.find((r) => r.id === 'INC1')
    expect(inc?.kind).toBe('incorporation')
    if (inc?.kind === 'incorporation') {
      expect(inc.directors).toEqual(['Asha Verma'])
      expect(inc.capitalInr).toBe(100000)
    }

    const gen = result.records.find((r) => r.id === 'GEN1')
    expect(gen?.kind).toBe('unknown')
    expect(gen?.form).toBe('Custom audit note')
  })
})

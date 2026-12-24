import { describe, expect, it } from 'vitest'
import { parseFilingsPayload } from './parse.ts'
import { reconcileFilings } from './reconcile.ts'

describe('reconcileFilings', () => {
  it('deduplicates semantically identical IDs after date normalization regardless of order', () => {
    const parsed = parseFilingsPayload({
      company: 'Dup Co',
      filings: [
        {
          id: 'D1',
          form: 'Accounts',
          filed: '2019-10-29',
          financial_year: '2018-19',
          unit: 'lakhs',
          revenue: 214.7,
          profit: 18.2,
        },
        {
          id: 'D1',
          form: 'Accounts',
          filed: '29/10/2019',
          financial_year: '2018-19',
          unit: 'lakhs',
          revenue: 214.7,
          profit: 18.2,
        },
      ],
    })
    const rec = reconcileFilings(parsed.records)
    expect(rec.canonicalRecords).toHaveLength(1)
    expect(rec.selectedAccountsByYear.get('2018-19')?.revenueInr).toBe(21470000)
    expect(rec.selectedAccountsByYear.get('2018-19')?.sourceIndices).toEqual([0, 1])
    expect(rec.issues.some((i) => i.kind === 'duplicate_removed')).toBe(true)
  })

  it('refuses to merge conflicting duplicate IDs and marks the year conflicting', () => {
    const parsed = parseFilingsPayload({
      company: 'Conflict Co',
      filings: [
        {
          id: 'C1',
          form: 'Accounts',
          filed: '2023-10-01',
          financial_year: '2022-23',
          unit: 'lakhs',
          revenue: 100,
          profit: 10,
        },
        {
          id: 'C1',
          form: 'Accounts',
          filed: '2023-10-01',
          financial_year: '2022-23',
          unit: 'lakhs',
          revenue: 120,
          profit: 10,
        },
      ],
    })
    const rec = reconcileFilings(parsed.records)
    expect(rec.canonicalRecords).toHaveLength(0)
    expect(rec.conflictingAccountYears.has('2022-23')).toBe(true)
    expect(rec.issues.some((i) => i.kind === 'duplicate_conflict')).toBe(true)
  })

  it('does not treat "Not revised" as an explicit revision', () => {
    const parsed = parseFilingsPayload({
      company: 'NotRev Co',
      filings: [
        {
          id: 'R1',
          form: 'Accounts',
          filed: '2023-10-01',
          financial_year: '2022-23',
          unit: 'lakhs',
          revenue: 100,
          profit: 10,
        },
        {
          id: 'R2',
          form: 'Accounts',
          filed: '2023-12-01',
          financial_year: '2022-23',
          unit: 'lakhs',
          revenue: 105,
          profit: 12,
          note: 'Not revised',
        },
      ],
    })
    const rec = reconcileFilings(parsed.records)
    expect(rec.conflictingAccountYears.has('2022-23')).toBe(true)
    expect(rec.selectedAccountsByYear.has('2022-23')).toBe(false)
    expect(rec.issues.some((i) => i.kind === 'accounts_conflict')).toBe(true)
  })

  it('rejects a revision whose filing date is earlier than the original', () => {
    const parsed = parseFilingsPayload({
      company: 'RevOrder Co',
      filings: [
        {
          id: 'R2',
          form: 'Accounts',
          filed: '2023-09-01',
          financial_year: '2022-23',
          unit: 'lakhs',
          revenue: 105,
          profit: 12,
          note: 'Revised',
        },
        {
          id: 'R1',
          form: 'Accounts',
          filed: '2023-10-01',
          financial_year: '2022-23',
          unit: 'lakhs',
          revenue: 100,
          profit: 10,
        },
      ],
    })
    const rec = reconcileFilings(parsed.records)
    expect(rec.conflictingAccountYears.has('2022-23')).toBe(true)
    expect(rec.issues.some((i) => i.kind === 'accounts_conflict')).toBe(true)
  })

  it('flags ambiguous multiple loans sharing lender and amount', () => {
    const parsed = parseFilingsPayload({
      company: 'Loan Co',
      filings: [
        {
          id: 'L1',
          form: 'Loan registered',
          filed: '2020-01-10',
          financial_year: null,
          lender: 'Alpha Bank',
          amount_inr: 5000000,
        },
        {
          id: 'L2',
          form: 'Loan registered',
          filed: '2021-01-10',
          financial_year: null,
          lender: 'alpha bank',
          amount_inr: 5000000,
        },
        {
          id: 'L3',
          form: 'Loan repaid',
          filed: '2022-01-10',
          financial_year: null,
          lender: 'Alpha Bank',
          amount_inr: 5000000,
        },
      ],
    })
    const rec = reconcileFilings(parsed.records)
    expect(rec.loanChecks).toHaveLength(1)
    expect(rec.loanChecks[0].status).toBe('ambiguous')
    expect(rec.issues.some((i) => i.kind === 'loan_match_ambiguous')).toBe(true)
  })

  it('marks multiple contradictory revised accounts as conflicting instead of choosing one', () => {
    const parsed = parseFilingsPayload({
      company: 'MultiRev Co',
      filings: [
        {
          id: 'M1',
          form: 'Accounts',
          filed: '2023-10-01',
          financial_year: '2022-23',
          unit: 'lakhs',
          revenue: 100,
          profit: 10,
        },
        {
          id: 'M2',
          form: 'Accounts',
          filed: '2023-11-15',
          financial_year: '2022-23',
          unit: 'lakhs',
          revenue: 110,
          profit: 12,
          note: 'Revised',
        },
        {
          id: 'M3',
          form: 'Accounts',
          filed: '2023-12-20',
          financial_year: '2022-23',
          unit: 'lakhs',
          revenue: 115,
          profit: 14,
          note: 'Revised accounts',
        },
      ],
    })
    const rec = reconcileFilings(parsed.records)
    expect(rec.conflictingAccountYears.has('2022-23')).toBe(true)
    expect(rec.selectedAccountsByYear.has('2022-23')).toBe(false)
    expect(rec.issues.some((i) => i.kind === 'accounts_conflict')).toBe(true)
  })
})

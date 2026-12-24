import { describe, expect, it } from 'vitest'
import rawFixture from '../data/filings.json'
import { buildStoryViewModel } from './story.ts'

describe('buildStoryViewModel — bundled fixture expectations (literal values)', () => {
  const model = buildStoryViewModel(rawFixture)

  it('reports exact record, ID, and financial year counts', () => {
    expect(model.ok).toBe(true)
    expect(model.company).toBe('Tarangini Packaging Private Limited')
    expect(model.totalRawRecords).toBe(19)
    expect(model.distinctFilingIds).toBe(18)
    expect(model.canonicalRecordCount).toBe(18)
    expect(model.rejectedCount).toBe(0)
    expect(model.years).toHaveLength(9)
    expect(model.resolvedAccountsYearsCount).toBe(8)
    expect(model.missingAccountsYearsCount).toBe(1)
    expect(model.disputedYearsCount).toBe(0)
    expect(model.fyRange).toEqual({ start: '2016-17', end: '2024-25' })
  })

  it('normalizes every financial year to exact literal INR amounts', () => {
    const byFy = new Map(model.years.map((y) => [y.financialYear, y]))

    expect(byFy.get('2016-17')?.accounts?.revenueInr).toBe(1840000)
    expect(byFy.get('2016-17')?.accounts?.profitInr).toBe(-310000)

    expect(byFy.get('2017-18')?.accounts?.revenueInr).toBe(9640000)
    expect(byFy.get('2017-18')?.accounts?.profitInr).toBe(410000)
    expect(byFy.get('2017-18')?.profitYoY).toBeNull() // prior year was a loss

    expect(byFy.get('2018-19')?.accounts?.id).toBe('S1081')
    expect(byFy.get('2018-19')?.accounts?.revenueInr).toBe(21470000)
    expect(byFy.get('2018-19')?.accounts?.profitInr).toBe(1820000)

    expect(byFy.get('2019-20')?.accounts?.revenueInr).toBe(19830000)
    expect(byFy.get('2019-20')?.accounts?.profitInr).toBe(-2260000)

    expect(byFy.get('2020-21')?.status).toBe('missing')
    expect(byFy.get('2020-21')?.accounts).toBeNull()

    expect(byFy.get('2021-22')?.status).toBe('revised')
    expect(byFy.get('2021-22')?.accounts?.id).toBe('S1171')
    expect(byFy.get('2021-22')?.accounts?.revenueInr).toBe(41290000)
    expect(byFy.get('2021-22')?.accounts?.profitInr).toBe(2980000)
    expect(byFy.get('2021-22')?.supersededAccounts.map((s) => s.id)).toEqual(['S1166'])
    expect(byFy.get('2021-22')?.revenueYoY).toBeNull() // missing FY 2020-21 gap

    expect(byFy.get('2022-23')?.accounts?.revenueInr).toBe(63800000)
    expect(byFy.get('2022-23')?.accounts?.profitInr).toBe(5400000)

    expect(byFy.get('2023-24')?.status).toBe('suspicious')
    expect(byFy.get('2023-24')?.accounts?.id).toBe('S1239')
    expect(byFy.get('2023-24')?.accounts?.revenueInr).toBe(891000)
    expect(byFy.get('2023-24')?.accounts?.profitInr).toBe(77000)

    // Recovery year must NOT be flagged as an independent error.
    expect(byFy.get('2024-25')?.status).toBe('reported')
    expect(byFy.get('2024-25')?.accounts?.id).toBe('S1266')
    expect(byFy.get('2024-25')?.accounts?.revenueInr).toBe(112460000)
    expect(byFy.get('2024-25')?.accounts?.profitInr).toBe(10230000)
  })

  it('places corporate events in the correct Indian FY and flags loan chronology', () => {
    const byFy = new Map(model.years.map((y) => [y.financialYear, y]))

    expect(byFy.get('2016-17')?.events.map((e) => e.id)).toEqual(['S1001', 'S1015'])
    expect(byFy.get('2017-18')?.events.map((e) => e.id)).toEqual(['S1043'])
    expect(byFy.get('2018-19')?.events.map((e) => e.id)).toEqual(['S1077'])
    expect(byFy.get('2019-20')?.events.map((e) => e.id)).toEqual(['S1190', 'S1102'])
    expect(byFy.get('2020-21')?.events.map((e) => e.id)).toEqual(['S1130', 'S1131'])
    expect(byFy.get('2022-23')?.events.map((e) => e.id)).toEqual(['S1205'])

    expect(model.loanChecks).toHaveLength(1)
    expect(model.loanChecks[0].status).toBe('invalid_sequence')
    expect(model.loanChecks[0].registeredIds).toEqual(['S1102'])
    expect(model.loanChecks[0].repaidIds).toEqual(['S1190'])
  })

  it('produces identical semantic results when source records are shuffled', () => {
    const reversed = {
      ...rawFixture,
      filings: [...rawFixture.filings].reverse(),
    }
    const shuffledModel = buildStoryViewModel(reversed)

    expect(shuffledModel.years.map((y) => ({
      fy: y.financialYear,
      status: y.status,
      rev: y.accounts?.revenueInr ?? null,
      prof: y.accounts?.profitInr ?? null,
      id: y.accounts?.id ?? null,
      events: y.events.map((e) => e.id),
    }))).toEqual(
      model.years.map((y) => ({
        fy: y.financialYear,
        status: y.status,
        rev: y.accounts?.revenueInr ?? null,
        prof: y.accounts?.profitInr ?? null,
        id: y.accounts?.id ?? null,
        events: y.events.map((e) => e.id),
      })),
    )

    expect(shuffledModel.loanChecks.map((l) => ({
      lender: l.lender,
      amountInr: l.amountInr,
      status: l.status,
      registeredIds: l.registeredIds,
      repaidIds: l.repaidIds,
    }))).toEqual(
      model.loanChecks.map((l) => ({
        lender: l.lender,
        amountInr: l.amountInr,
        status: l.status,
        registeredIds: l.registeredIds,
        repaidIds: l.repaidIds,
      })),
    )
  })
})

describe('buildStoryViewModel — synthetic edge cases', () => {
  it('handles empty filings array without inventing years', () => {
    const model = buildStoryViewModel({ company: 'Empty Co', filings: [] })
    expect(model.ok).toBe(true)
    expect(model.years).toEqual([])
    expect(model.fyRange).toBeNull()
    expect(model.latestReported).toBeNull()
  })

  it('keeps conflicting accounts years disputed rather than missing', () => {
    const model = buildStoryViewModel({
      company: 'Dispute Co',
      filings: [
        {
          id: 'A1',
          form: 'Accounts',
          filed: '2024-10-01',
          financial_year: '2023-24',
          unit: 'lakhs',
          revenue: 50,
          profit: 5,
        },
        {
          id: 'A2',
          form: 'Accounts',
          filed: '2024-11-01',
          financial_year: '2023-24',
          unit: 'lakhs',
          revenue: 60,
          profit: 6,
        },
      ],
    })
    expect(model.years).toHaveLength(1)
    expect(model.years[0].status).toBe('disputed')
    expect(model.years[0].accounts).toBeNull()
    expect(model.years[0].disputedAccounts).toHaveLength(2)
    expect(model.missingAccountsYearsCount).toBe(0)
    expect(model.disputedYearsCount).toBe(1)
  })

  it('caps gap-year expansion for extreme financial year spans', () => {
    const model = buildStoryViewModel({
      company: 'Extreme Span Co',
      filings: [
        {
          id: 'EARLY',
          form: 'Accounts',
          filed: '1951-10-01',
          financial_year: '1950-51',
          unit: 'rupees',
          revenue: 1000,
          profit: 100,
        },
        {
          id: 'LATE',
          form: 'Accounts',
          filed: '2051-10-01',
          financial_year: '2050-51',
          unit: 'rupees',
          revenue: 2000,
          profit: 200,
        },
      ],
    })
    expect(model.gapYearsTruncated).toBe(true)
    expect(model.years).toHaveLength(2)
    expect(model.issues.some((i) => i.kind === 'gap_years_truncated')).toBe(true)
  })

  it('preserves extremely long company names and large multi-decade histories', () => {
    const longName =
      'Supercalifragilisticexpialidocious Packaging & Industrial Manufacturing Holdings Private Limited India Division'
    const filings = Array.from({ length: 60 }, (_, idx) => {
      const startYear = 1965 + idx
      const fy = `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`
      return {
        id: `H${startYear}`,
        form: 'Accounts',
        filed: `${startYear + 1}-10-15`,
        financial_year: fy,
        unit: 'lakhs',
        revenue: 100 + idx * 5,
        profit: 10 + idx,
      }
    })

    const model = buildStoryViewModel({ company: longName, filings })
    expect(model.ok).toBe(true)
    expect(model.company).toBe(longName)
    expect(model.observedYearsCount).toBe(60)
    expect(model.resolvedAccountsYearsCount).toBe(60)
    expect(model.years).toHaveLength(60)
  })
})

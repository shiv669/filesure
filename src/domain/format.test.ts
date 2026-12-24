import { describe, expect, it } from 'vitest'
import { formatDate, formatFY, formatInr, formatInrCompact, formatPercent } from './format.ts'

describe('formatters', () => {
  it('formats INR using Indian numbering and separates zero from null', () => {
    expect(formatInr(112460000)).toBe('₹11,24,60,000')
    expect(formatInr(0)).toBe('₹0')
    expect(formatInr(null)).toBe('Not reported')
    expect(formatInr(-310000)).toBe('-₹3,10,000')
    expect(formatInr(123456.7)).toBe('₹1,23,456.70')
  })

  it('formats compact axis labels, FY labels, dates, and percentages', () => {
    expect(formatInrCompact(63800000)).toBe('₹6.38 Cr')
    expect(formatInrCompact(9640000)).toBe('₹96.4 L')
    expect(formatInrCompact(0)).toBe('₹0')
    expect(formatInrCompact(null)).toBe('—')
    expect(formatFY('2024-25')).toBe('FY 2024-25')
    expect(formatDate('2019-10-29')).toBe('29 Oct 2019')
    expect(formatPercent(0.5452)).toBe('+54.5%')
    expect(formatPercent(-0.076)).toBe('-7.6%')
    expect(formatPercent(null)).toBe('N/A')
  })
})

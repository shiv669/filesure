const inrWholeFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

const inrFractionFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/**
 * Formats an INR amount in Indian numbering (₹1,12,46,000).
 * Keeps null/unknown strictly distinct from numeric 0 (₹0).
 * Preserves fractional rupees instead of silently rounding them to whole rupees.
 */
export function formatInr(amount: number | null): string {
  if (amount === null || !Number.isFinite(amount)) {
    return 'Not reported'
  }
  if (Object.is(amount, -0) || amount === 0) {
    return '₹0'
  }
  if (Number.isInteger(amount)) {
    return inrWholeFormatter.format(amount)
  }
  const decimals = amount.toString().split('.')[1]?.length ?? 0
  if (decimals <= 2) {
    return inrFractionFormatter.format(amount)
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: Math.min(decimals, 6),
  }).format(amount)
}

/**
 * Compact INR formatting for chart axes (e.g. ₹6.38 Cr, ₹96.4 L, ₹0).
 */
export function formatInrCompact(amount: number | null): string {
  if (amount === null || !Number.isFinite(amount)) {
    return '—'
  }
  if (amount === 0) {
    return '₹0'
  }
  const sign = amount < 0 ? '-' : ''
  const abs = Math.abs(amount)
  if (abs >= 10_000_000) {
    return `${sign}₹${trimTrailingZeros((abs / 10_000_000).toFixed(2))} Cr`
  }
  if (abs >= 100_000) {
    return `${sign}₹${trimTrailingZeros((abs / 100_000).toFixed(2))} L`
  }
  if (abs >= 1_000) {
    return `${sign}₹${trimTrailingZeros((abs / 1_000).toFixed(1))} K`
  }
  return `${sign}₹${trimTrailingZeros(abs.toFixed(2))}`
}

function trimTrailingZeros(value: string): string {
  return value.replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1')
}

export function formatFY(fy: string): string {
  return `FY ${fy}`
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * Formats a normalized ISO date (YYYY-MM-DD) without timezone conversion.
 */
export function formatDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!match) return iso
  const day = Number(match[3])
  const monthIdx = Number(match[2]) - 1
  if (monthIdx < 0 || monthIdx > 11) return iso
  return `${day} ${MONTH_SHORT[monthIdx]} ${match[1]}`
}

export function formatPercent(ratio: number | null): string {
  if (ratio === null || !Number.isFinite(ratio)) {
    return 'N/A'
  }
  const pct = ratio * 100
  const sign = pct > 0 ? '+' : ''
  return `${sign}${pct.toFixed(1)}%`
}

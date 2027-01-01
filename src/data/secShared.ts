export type SecDisplayUnit = 'billions' | 'millions'

export function sumOrNull(
  values: ReadonlyArray<number | null | undefined>,
): number | null {
  let total = 0
  for (const value of values) {
    if (value === null || value === undefined || !Number.isFinite(value)) {
      return null
    }
    total += value
  }
  return total
}

export function scaleUsdOrNull(
  value: number | null | undefined,
  unit: SecDisplayUnit,
): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return null
  }

  const divisor = unit === 'billions' ? 1_000_000_000 : 1_000_000
  const rounded = Math.round((value / divisor) * 100) / 100
  return rounded === 0 ? 0 : rounded
}

export function sortRecentYears<T extends { periodEnd: string }>(
  years: T[],
  limit: number = 5,
): T[] {
  return [...years]
    .sort((left, right) => left.periodEnd.localeCompare(right.periodEnd))
    .slice(-limit)
}

const axisFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0,
})

export function formatSecAxisTick(value: number, unit: SecDisplayUnit): string {
  const suffix = unit === 'billions' ? 'B' : 'M'
  const formatted = axisFormatter.format(Math.abs(value))
  return value < 0 ? `-$${formatted}${suffix}` : `$${formatted}${suffix}`
}

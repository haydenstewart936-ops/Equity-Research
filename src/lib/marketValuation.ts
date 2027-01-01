type NullableNumber = number | null | undefined

function isFiniteNumber(value: NullableNumber): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

export function calculateMarketCap(
  price: NullableNumber,
  dilutedShares: NullableNumber,
): number | null {
  if (
    !isFiniteNumber(price) ||
    price <= 0 ||
    !isFiniteNumber(dilutedShares) ||
    dilutedShares <= 0
  ) {
    return null
  }

  return price * dilutedShares
}

export function calculateTrailingPe(
  marketCap: NullableNumber,
  netIncome: NullableNumber,
): number | 'N/M' | null {
  if (!isFiniteNumber(marketCap) || !isFiniteNumber(netIncome)) return null
  if (netIncome <= 0) return 'N/M'
  if (marketCap <= 0) return null

  return marketCap / netIncome
}

export function calculateEnterpriseValue(
  marketCap: NullableNumber,
  totalDebt: NullableNumber,
  cashAndMarketableSecurities: NullableNumber,
): number | null {
  if (
    !isFiniteNumber(marketCap) ||
    marketCap <= 0 ||
    !isFiniteNumber(totalDebt) ||
    !isFiniteNumber(cashAndMarketableSecurities)
  ) {
    return null
  }

  return marketCap + totalDebt - cashAndMarketableSecurities
}

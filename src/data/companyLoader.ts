import { sampleCompanies } from './sampleCompanies'
import type { CompanyFinancialData } from '../types/financials'

export async function loadCompanyByTicker(
  ticker: string | undefined,
): Promise<CompanyFinancialData | null> {
  if (!ticker) return null

  const normalizedTicker = ticker.trim().toUpperCase()
  return (
    sampleCompanies.find((company) => company.ticker.toUpperCase() === normalizedTicker) ??
    null
  )
}

import { sampleCompany } from './sampleCompany'
import type { CompanyFinancialData } from '../types/financials'

export async function loadCompanyByTicker(
  ticker: string | undefined,
): Promise<CompanyFinancialData | null> {
  if (!ticker) return null

  const normalizedTicker = ticker.trim().toUpperCase()
  if (normalizedTicker !== sampleCompany.ticker.toUpperCase()) return null

  return sampleCompany
}

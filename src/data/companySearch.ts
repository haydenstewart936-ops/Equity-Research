import { sampleCompanies } from './sampleCompanies'
import type { CompanyFinancialData } from '../types/financials'

export function searchSampleCompanies(query: string): CompanyFinancialData[] {
  const normalizedQuery = query.trim().toLocaleLowerCase()
  if (normalizedQuery === '') return sampleCompanies

  return sampleCompanies.filter(
    (company) =>
      company.name.toLocaleLowerCase().includes(normalizedQuery) ||
      company.ticker.toLocaleLowerCase().includes(normalizedQuery),
  )
}

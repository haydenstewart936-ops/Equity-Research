import { cedarValeFoods } from './sampleCompanyCedarVale'
import { kestrelHarborRobotics } from './sampleCompanyKestrelHarbor'
import { sampleCompany } from './sampleCompany'
import type { CompanyFinancialData } from '../types/financials'

export const sampleCompanies: CompanyFinancialData[] = [
  sampleCompany,
  cedarValeFoods,
  kestrelHarborRobotics,
]

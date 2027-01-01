export interface SecIncomeStatementPeriod {
  start: string
  end: string
}

export interface SecIncomeStatementSource {
  tag: string
  form: '10-K' | '10-K/A'
  accessionNumber: string
  filed: string
  filingUrl: string
  period: SecIncomeStatementPeriod
}

export interface SecIncomeStatementValue {
  value: number | null
  unit: 'USD' | null
  source: SecIncomeStatementSource | null
}

export interface SecAnnualIncomeStatement {
  fiscalYear: number
  periodEnd: string
  revenue: SecIncomeStatementValue
  operatingIncome: SecIncomeStatementValue
  netIncome: SecIncomeStatementValue
}

export interface SecAaplIncomeStatementResponse {
  ticker: 'AAPL'
  cik: '0000320193'
  companyName: string
  years: SecAnnualIncomeStatement[]
}

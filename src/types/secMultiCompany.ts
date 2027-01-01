export interface SecMultiCompanySource {
  tag: string
  form: '10-K' | '10-K/A'
  accessionNumber: string
  filed: string
  filingUrl: string
  periodStart: string
  periodEnd: string
}

export interface SecMultiCompanyValue {
  value: number | null
  unit: 'USD' | null
  source: SecMultiCompanySource | null
}

export interface SecMultiCompanyAnnualIncomeStatement {
  fiscalYear: number
  periodEnd: string
  revenue: SecMultiCompanyValue
  operatingIncome: SecMultiCompanyValue
  netIncome: SecMultiCompanyValue
}

export interface SecMultiCompanyIncomeStatementResponse {
  ticker: string
  cik: string
  companyName: string
  years: SecMultiCompanyAnnualIncomeStatement[]
}

export interface SecTickerSearchMatch {
  ticker: string
  cik: string
  title: string
}

export interface SecMultiCompanyFact {
  start?: string
  end: string
  val: number
  accn: string
  form: string
  filed: string
  fy?: number
  fp?: string
}

export interface SecMultiCompanyFactConcept {
  label?: string
  units?: Record<string, SecMultiCompanyFact[] | undefined>
}

export interface SecMultiCompanyFactsSnapshot {
  cik: number
  entityName: string
  facts: {
    'us-gaap'?: Record<string, SecMultiCompanyFactConcept | undefined>
  }
}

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

export interface SecMultiCompanyInstantSource {
  tag: string
  form: '10-K' | '10-K/A'
  accessionNumber: string
  filed: string
  filingUrl: string
  periodEnd: string
}

export interface SecMultiCompanyInstantValue {
  value: number | null
  unit: 'USD' | null
  source: SecMultiCompanyInstantSource | null
}

export interface SecMultiCompanyDebtComponent {
  name:
    | 'shortTermBorrowings'
    | 'debtCurrentIncludingLeases'
    | 'longTermDebtCurrent'
    | 'commercialPaper'
    | 'longTermDebtNoncurrent'
    | 'longTermDebtTotal'
    | 'currentPortionDeduction'
  value: number
  source: SecMultiCompanyInstantSource
}

export interface SecMultiCompanyDebtValue extends SecMultiCompanyInstantValue {
  components: SecMultiCompanyDebtComponent[]
}

export interface SecMultiCompanyAnnualBalanceSheet {
  fiscalYear: number
  periodEnd: string
  cashAndCashEquivalents: SecMultiCompanyInstantValue
  shortTermInvestments: SecMultiCompanyInstantValue
  accountsReceivable: SecMultiCompanyInstantValue
  inventory: SecMultiCompanyInstantValue
  totalCurrentAssets: SecMultiCompanyInstantValue
  propertyPlantAndEquipment: SecMultiCompanyInstantValue
  goodwill: SecMultiCompanyInstantValue
  intangibleAssets: SecMultiCompanyInstantValue
  totalAssets: SecMultiCompanyInstantValue
  accountsPayable: SecMultiCompanyInstantValue
  shortTermDebt: SecMultiCompanyDebtValue
  totalCurrentLiabilities: SecMultiCompanyInstantValue
  longTermDebt: SecMultiCompanyDebtValue
  totalLiabilities: SecMultiCompanyInstantValue
  totalShareholdersEquity: SecMultiCompanyInstantValue
}

export interface SecMultiCompanyBalanceSheetResponse {
  ticker: string
  cik: string
  companyName: string
  years: SecMultiCompanyAnnualBalanceSheet[]
}

export interface SecMultiCompanyAnnualCashFlow {
  fiscalYear: number
  periodEnd: string
  netIncome: SecMultiCompanyValue
  depreciationAndAmortization: SecMultiCompanyValue
  shareBasedCompensation: SecMultiCompanyValue
  operatingCashFlow: SecMultiCompanyValue
  capitalExpenditures: SecMultiCompanyValue
  investingCashFlow: SecMultiCompanyValue
  dividendsPaid: SecMultiCompanyValue
  shareRepurchases: SecMultiCompanyValue
  financingCashFlow: SecMultiCompanyValue
  netChangeInCash: SecMultiCompanyValue
}

export interface SecMultiCompanyCashFlowResponse {
  ticker: string
  cik: string
  companyName: string
  years: SecMultiCompanyAnnualCashFlow[]
}

export interface SecMultiCompanyDilutedSharesValue {
  value: number | null
  unit: 'shares' | null
  source: SecMultiCompanySource | null
}

export interface SecMultiCompanySharesOutstandingValue {
  value: number | null
  unit: 'shares' | null
  source: SecMultiCompanyInstantSource | null
}

export type SecMultiCompanyDcfEligibility =
  | 'eligible'
  | 'bank'
  | 'insurer'
  | 'reit'
  | 'unknown'

export interface SecMultiCompanyIndustry {
  sicCode: string | null
  sicDescription: string | null
  dcfEligibility: SecMultiCompanyDcfEligibility
}

export interface SecMultiCompanyValuationInputsResponse {
  ticker: string
  cik: string
  companyName: string
  fiscalYear: number
  periodEnd: string
  industry: SecMultiCompanyIndustry
  revenue: SecMultiCompanyValue
  operatingIncome: SecMultiCompanyValue
  incomeBeforeTaxes: SecMultiCompanyValue
  incomeTaxExpense: SecMultiCompanyValue
  netIncome: SecMultiCompanyValue
  operatingCashFlow: SecMultiCompanyValue
  capitalExpenditures: SecMultiCompanyValue
  depreciationAndAmortization: SecMultiCompanyValue
  cashAndCashEquivalents: SecMultiCompanyInstantValue
  shortTermInvestments: SecMultiCompanyInstantValue
  noncurrentMarketableSecurities: SecMultiCompanyInstantValue
  shortTermDebt: SecMultiCompanyDebtValue
  longTermDebt: SecMultiCompanyDebtValue
  dilutedShares: SecMultiCompanyDilutedSharesValue
  sharesOutstanding: SecMultiCompanySharesOutstandingValue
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
    dei?: Record<string, SecMultiCompanyFactConcept | undefined>
  }
}

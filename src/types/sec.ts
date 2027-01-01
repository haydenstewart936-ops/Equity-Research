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

export interface SecShareCountValue {
  value: number | null
  unit: 'shares' | null
  source: SecIncomeStatementSource | null
}

export interface SecAnnualIncomeStatement {
  fiscalYear: number
  periodEnd: string
  revenue: SecIncomeStatementValue
  operatingIncome: SecIncomeStatementValue
  netIncome: SecIncomeStatementValue
  weightedAverageDilutedShares?: SecShareCountValue
}

export interface SecAaplIncomeStatementResponse {
  ticker: 'AAPL'
  cik: '0000320193'
  companyName: string
  years: SecAnnualIncomeStatement[]
}

export interface SecBalanceSheetSource {
  tag: string
  form: '10-K' | '10-K/A'
  accessionNumber: string
  filed: string
  filingUrl: string
  periodEnd: string
}

export interface SecBalanceSheetValue {
  value: number | null
  unit: 'USD' | null
  source: SecBalanceSheetSource | null
}

export interface SecAnnualBalanceSheet {
  fiscalYear: number
  periodEnd: string
  cashAndCashEquivalents: SecBalanceSheetValue
  currentMarketableSecurities: SecBalanceSheetValue
  accountsReceivable: SecBalanceSheetValue
  vendorNontradeReceivables: SecBalanceSheetValue
  inventory: SecBalanceSheetValue
  otherCurrentAssets: SecBalanceSheetValue
  totalCurrentAssets: SecBalanceSheetValue
  noncurrentMarketableSecurities: SecBalanceSheetValue
  propertyPlantAndEquipment: SecBalanceSheetValue
  noncurrentIntangibleAssets: SecBalanceSheetValue
  otherNoncurrentAssets: SecBalanceSheetValue
  totalNoncurrentAssets: SecBalanceSheetValue
  totalAssets: SecBalanceSheetValue
  accountsPayable: SecBalanceSheetValue
  otherCurrentLiabilities: SecBalanceSheetValue
  deferredRevenue: SecBalanceSheetValue
  commercialPaper: SecBalanceSheetValue
  currentTermDebt: SecBalanceSheetValue
  totalCurrentLiabilities: SecBalanceSheetValue
  noncurrentTermDebt: SecBalanceSheetValue
  otherNoncurrentLiabilities: SecBalanceSheetValue
  totalNoncurrentLiabilities: SecBalanceSheetValue
  totalLiabilities: SecBalanceSheetValue
  commonStockAndAdditionalPaidInCapital: SecBalanceSheetValue
  retainedEarnings: SecBalanceSheetValue
  accumulatedOtherComprehensiveIncomeLoss: SecBalanceSheetValue
  totalShareholdersEquity: SecBalanceSheetValue
  totalLiabilitiesAndStockholdersEquity: SecBalanceSheetValue
}

export interface SecAaplBalanceSheetResponse {
  ticker: 'AAPL'
  cik: '0000320193'
  companyName: string
  years: SecAnnualBalanceSheet[]
}

export interface SecCashFlowStatementSource {
  tag: string
  form: '10-K' | '10-K/A'
  accessionNumber: string
  filed: string
  filingUrl: string
  period: SecIncomeStatementPeriod
}

export interface SecCashFlowStatementValue {
  value: number | null
  unit: 'USD' | null
  source: SecCashFlowStatementSource | null
}

export interface SecAnnualCashFlowStatement {
  fiscalYear: number
  periodEnd: string
  netIncome: SecCashFlowStatementValue
  depreciationAndAmortization: SecCashFlowStatementValue
  shareBasedCompensation: SecCashFlowStatementValue
  otherNoncashAdjustments: SecCashFlowStatementValue
  accountsReceivableChange: SecCashFlowStatementValue
  vendorNontradeReceivablesChange: SecCashFlowStatementValue
  inventoryChange: SecCashFlowStatementValue
  otherOperatingAssetsChange: SecCashFlowStatementValue
  accountsPayableChange: SecCashFlowStatementValue
  otherOperatingLiabilitiesChange: SecCashFlowStatementValue
  netCashFromOperatingActivities: SecCashFlowStatementValue
  marketableSecuritiesPurchases: SecCashFlowStatementValue
  marketableSecuritiesMaturities: SecCashFlowStatementValue
  marketableSecuritiesSales: SecCashFlowStatementValue
  propertyPlantAndEquipmentPurchases: SecCashFlowStatementValue
  otherInvestingActivities: SecCashFlowStatementValue
  netCashFromInvestingActivities: SecCashFlowStatementValue
  taxWithholdingPaymentsForEquityAwards: SecCashFlowStatementValue
  dividendsPaid: SecCashFlowStatementValue
  shareRepurchases: SecCashFlowStatementValue
  proceedsFromLongTermDebt: SecCashFlowStatementValue
  repaymentsOfLongTermDebt: SecCashFlowStatementValue
  shortTermDebtNetChangeMoreThanThreeMonths: SecCashFlowStatementValue
  shortTermDebtNetChangeThreeMonthsOrLess: SecCashFlowStatementValue
  otherFinancingActivities: SecCashFlowStatementValue
  netCashFromFinancingActivities: SecCashFlowStatementValue
  netChangeInCash: SecCashFlowStatementValue
}

export interface SecAaplCashFlowStatementResponse {
  ticker: 'AAPL'
  cik: '0000320193'
  companyName: string
  years: SecAnnualCashFlowStatement[]
}

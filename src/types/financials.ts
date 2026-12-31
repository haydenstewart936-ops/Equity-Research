export const USD_MILLIONS = 'USD millions' as const

export type MonetaryUnit = typeof USD_MILLIONS

export interface CompanyProfile {
  name: string
  ticker: string
  sector: string
  description: string
  sampleDataLabel: 'Fictional sample data only'
}

interface StatementBase {
  unit: MonetaryUnit
}

export interface IncomeStatement extends StatementBase {
  revenue: number
  costOfRevenue: number
  grossProfit: number
  researchAndDevelopmentExpense: number
  sellingGeneralAndAdministrativeExpense: number
  depreciationAndAmortizationExpense: number
  operatingIncome: number
  interestExpense: number
  incomeBeforeTaxes: number
  incomeTaxExpense: number
  netIncome: number
}

export interface BalanceSheet extends StatementBase {
  cashAndCashEquivalents: number
  accountsReceivable: number
  inventory: number
  otherCurrentAssets: number
  totalCurrentAssets: number
  propertyPlantAndEquipment: number
  otherNonCurrentAssets: number
  totalAssets: number
  accountsPayable: number
  accruedLiabilities: number
  shortTermDebt: number
  totalCurrentLiabilities: number
  longTermDebt: number
  totalLiabilities: number
  commonStock: number
  retainedEarnings: number
  totalShareholdersEquity: number
  totalLiabilitiesAndEquity: number
}

export interface CashFlowStatement extends StatementBase {
  beginningCash: number
  netIncome: number
  depreciationAndAmortizationAddBack: number
  changeInAccountsReceivable: number
  changeInInventory: number
  changeInOtherCurrentAssets: number
  changeInAccountsPayable: number
  changeInAccruedLiabilities: number
  netChangeInWorkingCapital: number
  netCashFromOperatingActivities: number
  capitalExpenditures: number
  netCashFromInvestingActivities: number
  shortTermDebtIssued: number
  shortTermDebtRepaid: number
  longTermDebtIssued: number
  longTermDebtRepaid: number
  dividendsPaid: number
  netCashFromFinancingActivities: number
  netChangeInCash: number
  endingCash: number
}

export interface AnnualFinancials {
  fiscalYear: number
  fiscalYearLabel: string
  sampleSharePriceUSDPerShare: number
  dilutedSharesOutstandingMillions: number
  incomeStatement: IncomeStatement
  balanceSheet: BalanceSheet
  cashFlowStatement: CashFlowStatement
}

export interface OpeningBalanceSheet {
  fiscalYear: number
  fiscalYearLabel: string
  balanceSheet: BalanceSheet
}

export interface CompanyFinancialData extends CompanyProfile {
  monetaryUnit: MonetaryUnit
  signConvention: string
  openingBalanceSheet: OpeningBalanceSheet
  annualFinancials: AnnualFinancials[]
}

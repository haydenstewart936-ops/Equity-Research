export interface DcfAssumptions {
  revenueGrowth: number
  operatingMargin: number
  taxRate: number
  depreciationAndAmortizationPercentOfRevenue: number
  capitalExpendituresPercentOfRevenue: number
  workingCapitalInvestmentPercentOfRevenue: number
  riskFreeRate: number
  beta: number
  equityRiskPremium: number
  costOfDebt: number
  marketValueOfDebtUsdMillions: number
  terminalGrowth: number
}

export type DcfAssumptionKey = keyof DcfAssumptions

export type DcfAssumptionFields = Record<DcfAssumptionKey, string>

export type DcfAssumptionsParseResult =
  | { valid: true; assumptions: DcfAssumptions }
  | {
      valid: false
      fieldErrors: Partial<Record<DcfAssumptionKey, string>>
    }

export interface DcfForecastYear {
  fiscalYear: number
  fiscalYearLabel: string
  period: number
  revenueUsdMillions: number
  operatingIncomeUsdMillions: number
  operatingTaxesUsdMillions: number
  nopatUsdMillions: number
  depreciationAndAmortizationUsdMillions: number
  workingCapitalInvestmentUsdMillions: number
  workingCapitalCashEffectUsdMillions: number
  capitalExpendituresUsdMillions: number
  unleveredFreeCashFlowUsdMillions: number
  discountFactor: number
  presentValueUsdMillions: number
}

export interface DcfSensitivityRow {
  wacc: number
  impliedSharePrices: Array<number | 'N/M'>
}

export interface DcfSensitivityTable {
  terminalGrowthRates: number[]
  rows: DcfSensitivityRow[]
}

export interface DcfOutput {
  costOfEquity: number
  afterTaxCostOfDebt: number
  marketValueOfEquityUsdMillions: number
  marketValueOfDebtUsdMillions: number
  equityWeight: number
  debtWeight: number
  wacc: number
  terminalGrowth: number
  forecastYears: DcfForecastYear[]
  terminalValueUsdMillions: number
  terminalValueDiscountFactor: number
  presentValueOfTerminalValueUsdMillions: number
  terminalValuePercentOfEnterpriseValue: number | 'N/M'
  enterpriseValueUsdMillions: number
  balanceSheetDebtUsdMillions: number
  cashUsdMillions: number
  equityValueUsdMillions: number
  dilutedSharesOutstandingMillions: number
  impliedSharePriceUsdPerShare: number
  sampleSharePriceUsdPerShare: number
  upsideDownsidePercent: number
  sensitivity: DcfSensitivityTable
}

export type DcfCalculationResult =
  | { valid: true; output: DcfOutput }
  | { valid: false; errors: string[] }

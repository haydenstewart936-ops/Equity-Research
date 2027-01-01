import type { CompanyFinancialData } from '../types/financials'
import type {
  DcfAssumptionFields,
  DcfAssumptionKey,
  DcfAssumptions,
  DcfAssumptionsParseResult,
  DcfCalculationResult,
  DcfForecastYear,
  DcfOutput,
  DcfSensitivityTable,
} from '../types/dcf'

const illustrativeDcfDefaultsByTicker: Record<string, DcfAssumptionFields> = {
  BMDV: {
    revenueGrowth: '8',
    operatingMargin: '22.6',
    taxRate: '20.6',
    depreciationAndAmortizationPercentOfRevenue: '4.5',
    capitalExpendituresPercentOfRevenue: '7.7',
    workingCapitalInvestmentPercentOfRevenue: '1.5',
    riskFreeRate: '4',
    beta: '1.1',
    equityRiskPremium: '5.5',
    costOfDebt: '6.5',
    marketValueOfDebtUsdMillions: '98',
    terminalGrowth: '3',
  },
  CVFD: {
    revenueGrowth: '5.5',
    operatingMargin: '22.9',
    taxRate: '20',
    depreciationAndAmortizationPercentOfRevenue: '3.3',
    capitalExpendituresPercentOfRevenue: '7.6',
    workingCapitalInvestmentPercentOfRevenue: '1.4',
    riskFreeRate: '3.9',
    beta: '0.8',
    equityRiskPremium: '5.6',
    costOfDebt: '6.2',
    marketValueOfDebtUsdMillions: '35',
    terminalGrowth: '3',
  },
  KHRB: {
    revenueGrowth: '4',
    operatingMargin: '12',
    taxRate: '20',
    depreciationAndAmortizationPercentOfRevenue: '6.7',
    capitalExpendituresPercentOfRevenue: '8',
    workingCapitalInvestmentPercentOfRevenue: '2',
    riskFreeRate: '4.2',
    beta: '1.35',
    equityRiskPremium: '5.5',
    costOfDebt: '7.8',
    marketValueOfDebtUsdMillions: '195',
    terminalGrowth: '2.5',
  },
}

export const DEFAULT_DCF_ASSUMPTION_FIELDS = illustrativeDcfDefaultsByTicker.BMDV

export function getDcfDefaultAssumptionFields(ticker: string): DcfAssumptionFields {
  const normalizedTicker = ticker.trim().toUpperCase()
  return {
    ...(illustrativeDcfDefaultsByTicker[normalizedTicker] ??
      DEFAULT_DCF_ASSUMPTION_FIELDS),
  }
}

const percentageKeys = new Set<DcfAssumptionKey>([
  'revenueGrowth',
  'operatingMargin',
  'taxRate',
  'depreciationAndAmortizationPercentOfRevenue',
  'capitalExpendituresPercentOfRevenue',
  'workingCapitalInvestmentPercentOfRevenue',
  'riskFreeRate',
  'equityRiskPremium',
  'costOfDebt',
  'terminalGrowth',
])

const assumptionKeys: DcfAssumptionKey[] = [
  'revenueGrowth',
  'operatingMargin',
  'taxRate',
  'depreciationAndAmortizationPercentOfRevenue',
  'capitalExpendituresPercentOfRevenue',
  'workingCapitalInvestmentPercentOfRevenue',
  'riskFreeRate',
  'beta',
  'equityRiskPremium',
  'costOfDebt',
  'marketValueOfDebtUsdMillions',
  'terminalGrowth',
]

function assumptionFieldErrors(
  assumptions: DcfAssumptions,
): Partial<Record<DcfAssumptionKey, string>> {
  const errors: Partial<Record<DcfAssumptionKey, string>> = {}

  for (const key of assumptionKeys) {
    if (!Number.isFinite(assumptions[key])) {
      errors[key] = 'Enter a finite number.'
    }
  }
  if (assumptions.revenueGrowth <= -1) {
    errors.revenueGrowth = 'Revenue growth must be greater than -100%.'
  }
  if (assumptions.taxRate < 0 || assumptions.taxRate > 1) {
    errors.taxRate = 'Tax rate must be between 0% and 100%.'
  }
  if (assumptions.depreciationAndAmortizationPercentOfRevenue < 0) {
    errors.depreciationAndAmortizationPercentOfRevenue = 'D&A cannot be negative.'
  }
  if (assumptions.capitalExpendituresPercentOfRevenue < 0) {
    errors.capitalExpendituresPercentOfRevenue = 'Capex cannot be negative.'
  }
  if (assumptions.riskFreeRate < 0 || assumptions.riskFreeRate > 1) {
    errors.riskFreeRate = 'Risk-free rate must be between 0% and 100%.'
  }
  if (assumptions.beta < 0) {
    errors.beta = 'Beta cannot be negative.'
  }
  if (assumptions.equityRiskPremium < 0 || assumptions.equityRiskPremium > 1) {
    errors.equityRiskPremium = 'Equity risk premium must be between 0% and 100%.'
  }
  if (assumptions.costOfDebt < 0 || assumptions.costOfDebt > 1) {
    errors.costOfDebt = 'Cost of debt must be between 0% and 100%.'
  }
  if (assumptions.marketValueOfDebtUsdMillions < 0) {
    errors.marketValueOfDebtUsdMillions = 'Market value of debt cannot be negative.'
  }

  return errors
}

export function parseDcfAssumptionFields(
  fields: DcfAssumptionFields,
): DcfAssumptionsParseResult {
  const fieldErrors: Partial<Record<DcfAssumptionKey, string>> = {}
  const parsed: Partial<Record<DcfAssumptionKey, number>> = {}

  for (const key of assumptionKeys) {
    const rawValue = fields[key]?.trim() ?? ''
    if (rawValue === '') {
      fieldErrors[key] = 'Enter a value.'
      continue
    }

    const inputValue = Number(rawValue)
    if (!Number.isFinite(inputValue)) {
      fieldErrors[key] = 'Enter a valid number.'
      continue
    }

    parsed[key] = percentageKeys.has(key) ? inputValue / 100 : inputValue
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { valid: false, fieldErrors }
  }

  const assumptions = parsed as DcfAssumptions
  Object.assign(fieldErrors, assumptionFieldErrors(assumptions))
  if (Object.keys(fieldErrors).length > 0) {
    return { valid: false, fieldErrors }
  }

  return { valid: true, assumptions }
}

function projectForecast(
  baseRevenue: number,
  baseFiscalYear: number,
  assumptions: DcfAssumptions,
): Omit<DcfForecastYear, 'discountFactor' | 'presentValueUsdMillions'>[] {
  const forecast: Omit<DcfForecastYear, 'discountFactor' | 'presentValueUsdMillions'>[] = []
  let priorRevenue = baseRevenue

  for (let period = 1; period <= 5; period += 1) {
    const revenue = priorRevenue * (1 + assumptions.revenueGrowth)
    const operatingIncome = revenue * assumptions.operatingMargin
    const operatingTaxes = operatingIncome * assumptions.taxRate
    const nopat = operatingIncome * (1 - assumptions.taxRate)
    const depreciationAndAmortization =
      revenue * assumptions.depreciationAndAmortizationPercentOfRevenue
    const workingCapitalInvestment =
      revenue * assumptions.workingCapitalInvestmentPercentOfRevenue
    const workingCapitalCashEffect = -workingCapitalInvestment
    const capitalExpenditures =
      revenue * assumptions.capitalExpendituresPercentOfRevenue
    const unleveredFreeCashFlow =
      nopat +
      depreciationAndAmortization +
      workingCapitalCashEffect -
      capitalExpenditures

    forecast.push({
      fiscalYear: baseFiscalYear + period,
      fiscalYearLabel: `FY ${baseFiscalYear + period}`,
      period,
      revenueUsdMillions: revenue,
      operatingIncomeUsdMillions: operatingIncome,
      operatingTaxesUsdMillions: operatingTaxes,
      nopatUsdMillions: nopat,
      depreciationAndAmortizationUsdMillions: depreciationAndAmortization,
      workingCapitalInvestmentUsdMillions: workingCapitalInvestment,
      workingCapitalCashEffectUsdMillions: workingCapitalCashEffect,
      capitalExpendituresUsdMillions: capitalExpenditures,
      unleveredFreeCashFlowUsdMillions: unleveredFreeCashFlow,
    })
    priorRevenue = revenue
  }

  return forecast
}

function presentValueOfForecast(
  forecast: Omit<DcfForecastYear, 'discountFactor' | 'presentValueUsdMillions'>[],
  wacc: number,
): DcfForecastYear[] {
  return forecast.map((year) => {
    const discountFactor = 1 / (1 + wacc) ** year.period
    return {
      ...year,
      discountFactor,
      presentValueUsdMillions:
        year.unleveredFreeCashFlowUsdMillions * discountFactor,
    }
  })
}

function sensitivityTable(
  forecast: DcfForecastYear[],
  baseWacc: number,
  baseTerminalGrowth: number,
  balanceSheetDebt: number,
  cash: number,
  dilutedShares: number,
): DcfSensitivityTable {
  const offsets = [-0.01, -0.005, 0, 0.005, 0.01]
  const waccRows = offsets.map((offset) => baseWacc + offset)
  const terminalGrowthRates = offsets.map((offset) => baseTerminalGrowth + offset)
  const finalYear = forecast[forecast.length - 1]

  return {
    terminalGrowthRates,
    rows: waccRows.map((wacc) => ({
      wacc,
      impliedSharePrices: terminalGrowthRates.map((growth) => {
        if (wacc <= 0 || growth >= wacc) return 'N/M'

        const presentValueOfForecasts = forecast.reduce(
          (total, year) =>
            total + year.unleveredFreeCashFlowUsdMillions / (1 + wacc) ** year.period,
          0,
        )
        const terminalValue =
          (finalYear.unleveredFreeCashFlowUsdMillions * (1 + growth)) /
          (wacc - growth)
        const presentValueOfTerminal = terminalValue / (1 + wacc) ** finalYear.period
        const enterpriseValue = presentValueOfForecasts + presentValueOfTerminal
        const equityValue = enterpriseValue - balanceSheetDebt + cash
        return equityValue / dilutedShares
      }),
    })),
  }
}

export function calculateDcf(
  company: CompanyFinancialData,
  assumptions: DcfAssumptions,
): DcfCalculationResult {
  const fieldErrors = assumptionFieldErrors(assumptions)
  if (Object.keys(fieldErrors).length > 0) {
    return {
      valid: false,
      errors: Object.values(fieldErrors),
    }
  }

  const baseYear = company.annualFinancials.find((year) => year.fiscalYear === 2025)
  if (!baseYear) {
    return { valid: false, errors: ['FY 2025 sample financial data is required.'] }
  }

  const marketValueOfEquity =
    baseYear.sampleSharePriceUSDPerShare * baseYear.dilutedSharesOutstandingMillions
  const marketValueOfDebt = assumptions.marketValueOfDebtUsdMillions
  const totalMarketCapital = marketValueOfEquity + marketValueOfDebt
  if (baseYear.sampleSharePriceUSDPerShare <= 0 || baseYear.dilutedSharesOutstandingMillions <= 0) {
    return {
      valid: false,
      errors: ['A positive FY 2025 sample share price and diluted share count are required.'],
    }
  }
  if (totalMarketCapital <= 0) {
    return { valid: false, errors: ['Total market value of debt and equity must be positive.'] }
  }

  const costOfEquity = assumptions.riskFreeRate + assumptions.beta * assumptions.equityRiskPremium
  const afterTaxCostOfDebt = assumptions.costOfDebt * (1 - assumptions.taxRate)
  const equityWeight = marketValueOfEquity / totalMarketCapital
  const debtWeight = marketValueOfDebt / totalMarketCapital
  const wacc = costOfEquity * equityWeight + afterTaxCostOfDebt * debtWeight
  if (wacc <= 0) {
    return { valid: false, errors: ['WACC must be greater than 0%.'] }
  }
  if (assumptions.terminalGrowth >= wacc) {
    return {
      valid: false,
      errors: ['Terminal growth must be less than WACC.'],
    }
  }

  const forecast = projectForecast(
    baseYear.incomeStatement.revenue,
    baseYear.fiscalYear,
    assumptions,
  )
  const forecastYears = presentValueOfForecast(forecast, wacc)
  const finalYear = forecastYears[forecastYears.length - 1]
  const terminalValue =
    (finalYear.unleveredFreeCashFlowUsdMillions * (1 + assumptions.terminalGrowth)) /
    (wacc - assumptions.terminalGrowth)
  const terminalValueDiscountFactor = finalYear.discountFactor
  const presentValueOfTerminalValue = terminalValue * terminalValueDiscountFactor
  const enterpriseValue =
    forecastYears.reduce((total, year) => total + year.presentValueUsdMillions, 0) +
    presentValueOfTerminalValue
  const terminalValuePercentOfEnterpriseValue =
    enterpriseValue > 0 ? presentValueOfTerminalValue / enterpriseValue : 'N/M'

  const balanceSheetDebt =
    baseYear.balanceSheet.shortTermDebt + baseYear.balanceSheet.longTermDebt
  const cash = baseYear.balanceSheet.cashAndCashEquivalents
  const equityValue = enterpriseValue - balanceSheetDebt + cash
  const dilutedShares = baseYear.dilutedSharesOutstandingMillions
  const impliedSharePrice = equityValue / dilutedShares
  const sampleSharePrice = baseYear.sampleSharePriceUSDPerShare

  const output: DcfOutput = {
    costOfEquity,
    afterTaxCostOfDebt,
    marketValueOfEquityUsdMillions: marketValueOfEquity,
    marketValueOfDebtUsdMillions: marketValueOfDebt,
    equityWeight,
    debtWeight,
    wacc,
    terminalGrowth: assumptions.terminalGrowth,
    forecastYears,
    terminalValueUsdMillions: terminalValue,
    terminalValueDiscountFactor,
    presentValueOfTerminalValueUsdMillions: presentValueOfTerminalValue,
    terminalValuePercentOfEnterpriseValue,
    enterpriseValueUsdMillions: enterpriseValue,
    balanceSheetDebtUsdMillions: balanceSheetDebt,
    cashUsdMillions: cash,
    equityValueUsdMillions: equityValue,
    dilutedSharesOutstandingMillions: dilutedShares,
    impliedSharePriceUsdPerShare: impliedSharePrice,
    sampleSharePriceUsdPerShare: sampleSharePrice,
    upsideDownsidePercent: impliedSharePrice / sampleSharePrice - 1,
    sensitivity: sensitivityTable(
      forecastYears,
      wacc,
      assumptions.terminalGrowth,
      balanceSheetDebt,
      cash,
      dilutedShares,
    ),
  }

  return { valid: true, output }
}

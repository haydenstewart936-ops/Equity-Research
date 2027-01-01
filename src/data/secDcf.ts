import { formatSecDate } from './secIncomeStatement'
import { sortRecentYears, sumOrNull } from './secShared'
import type {
  SecAaplBalanceSheetResponse,
  SecAaplCashFlowStatementResponse,
  SecAaplIncomeStatementResponse,
  SecIncomeStatementSource,
} from '../types/sec'

export interface SecDcfAssumptions {
  baseFiscalYear: number
  baseRevenueUsdMillions: number
  revenueGrowth: number
  operatingMargin: number
  taxRate: number
  daPercentOfRevenue: number
  capexPercentOfRevenue: number
  workingCapitalPercentOfRevenue: number
  riskFreeRate: number
  beta: number
  equityRiskPremium: number
  costOfDebt: number
  terminalGrowth: number
  totalDebtUsdMillions: number
  cashAndSecuritiesUsdMillions: number
  currentSharePriceUsd: number
  dilutedSharesMillions: number
}

export type SecDcfFieldKey =
  | 'baseRevenueUsdMillions'
  | 'revenueGrowth'
  | 'operatingMargin'
  | 'taxRate'
  | 'daPercentOfRevenue'
  | 'capexPercentOfRevenue'
  | 'workingCapitalPercentOfRevenue'
  | 'riskFreeRate'
  | 'beta'
  | 'equityRiskPremium'
  | 'costOfDebt'
  | 'terminalGrowth'
  | 'totalDebtUsdMillions'
  | 'cashAndSecuritiesUsdMillions'
  | 'currentSharePriceUsd'
  | 'dilutedSharesMillions'

export type SecDcfAssumptionFields = Record<SecDcfFieldKey, string>

export interface SecDcfBaselineMeta {
  fiscalYear: number
  periodEndLabel: string
  missingItems: string[]
  dilutedSharesSource: SecIncomeStatementSource | null
}

export interface SecDcfForecastYear {
  period: number
  fiscalYear: number
  fiscalYearLabel: string
  revenueUsdMillions: number
  operatingIncomeUsdMillions: number
  taxesUsdMillions: number
  nopatUsdMillions: number
  daUsdMillions: number
  workingCapitalCashEffectUsdMillions: number
  capexUsdMillions: number
  unleveredFreeCashFlowUsdMillions: number
  discountFactor: number
  presentValueUsdMillions: number
}

export interface SecDcfSensitivityRow {
  wacc: number
  impliedSharePrices: Array<number | 'Not meaningful'>
}

export interface SecDcfOutput {
  baseFiscalYear: number
  costOfEquity: number
  afterTaxCostOfDebt: number
  equityMarketValueUsdMillions: number
  debtMarketValueUsdMillions: number
  equityWeight: number
  debtWeight: number
  wacc: number
  forecastYears: SecDcfForecastYear[]
  terminalGrowth: number
  terminalValueUsdMillions: number
  terminalValueDiscountFactor: number
  presentValueOfTerminalValueUsdMillions: number
  enterpriseValueUsdMillions: number
  terminalValueShareOfEv: number | 'Not meaningful'
  cashAndSecuritiesUsdMillions: number
  totalDebtUsdMillions: number
  equityValueUsdMillions: number
  impliedSharePriceUsd: number
  currentSharePriceUsd: number
  upsideDownsidePercent: number
  sensitivity: {
    terminalGrowthRates: number[]
    rows: SecDcfSensitivityRow[]
  }
}

export type SecDcfParseResult =
  | { valid: true; assumptions: SecDcfAssumptions }
  | { valid: false; fieldErrors: Partial<Record<SecDcfFieldKey, string>> }

export type SecDcfCalculationResult =
  | { valid: true; output: SecDcfOutput }
  | { valid: false; errors: string[] }

const SENSITIVITY_OFFSETS = [-0.01, -0.005, 0, 0.005, 0.01] as const

function roundField(value: number, decimals: number): string {
  return value.toFixed(decimals)
}

export function buildDefaultSecDcfFields(
  income: SecAaplIncomeStatementResponse,
  balanceSheet: SecAaplBalanceSheetResponse,
  cashFlow: SecAaplCashFlowStatementResponse,
): { fields: SecDcfAssumptionFields; meta: SecDcfBaselineMeta } {
  const latestIncome = sortRecentYears(income.years, 1)[0]
  const latestBalance = sortRecentYears(balanceSheet.years, 1)[0]
  const latestCashFlow = sortRecentYears(cashFlow.years, 1)[0]

  const missingItems: string[] = []
  const revUsd = latestIncome?.revenue.value ?? null
  const opIncUsd = latestIncome?.operatingIncome.value ?? null
  const dilutedShares =
    latestIncome?.weightedAverageDilutedShares?.value ?? null
  const dilutedSharesSource =
    latestIncome?.weightedAverageDilutedShares?.source ?? null
  const daUsd = latestCashFlow?.depreciationAndAmortization.value ?? null
  const capexUsd = latestCashFlow?.propertyPlantAndEquipmentPurchases.value ?? null
  const totalDebtUsd = latestBalance
    ? sumOrNull([
        latestBalance.commercialPaper.value,
        latestBalance.currentTermDebt.value,
        latestBalance.noncurrentTermDebt.value,
      ])
    : null
  const cashSecUsd = latestBalance
    ? sumOrNull([
        latestBalance.cashAndCashEquivalents.value,
        latestBalance.currentMarketableSecurities.value,
        latestBalance.noncurrentMarketableSecurities.value,
      ])
    : null

  if (revUsd === null || revUsd <= 0) missingItems.push('Revenue')
  if (opIncUsd === null) missingItems.push('Operating income')
  if (dilutedShares === null || dilutedShares <= 0) {
    missingItems.push('Weighted-average diluted shares')
  }
  if (daUsd === null) missingItems.push('D&A')
  if (capexUsd === null) missingItems.push('CapEx')
  if (totalDebtUsd === null) missingItems.push('Total debt')
  if (cashSecUsd === null) missingItems.push('Cash & marketable securities')

  const validRev = revUsd !== null && revUsd > 0 ? revUsd : null

  return {
    meta: {
      fiscalYear: latestIncome?.fiscalYear ?? latestBalance?.fiscalYear ?? 2026,
      periodEndLabel: formatSecDate(
        latestIncome?.periodEnd ?? latestBalance?.periodEnd ?? null,
      ),
      missingItems,
      dilutedSharesSource,
    },
    fields: {
      baseRevenueUsdMillions:
        validRev !== null ? roundField(validRev / 1_000_000, 0) : '',
      revenueGrowth: '6.0',
      operatingMargin:
        validRev !== null && opIncUsd !== null
          ? roundField((opIncUsd / validRev) * 100, 1)
          : '',
      taxRate: '16.0',
      daPercentOfRevenue:
        validRev !== null && daUsd !== null
          ? roundField((daUsd / validRev) * 100, 1)
          : '',
      // CapEx is a negative outflow in our API; display as a positive % of revenue.
      capexPercentOfRevenue:
        validRev !== null && capexUsd !== null
          ? roundField((Math.abs(capexUsd) / validRev) * 100, 1)
          : '',
      workingCapitalPercentOfRevenue: '0.0',
      riskFreeRate: '4.3',
      beta: '1.20',
      equityRiskPremium: '5.0',
      costOfDebt: '4.5',
      terminalGrowth: '2.5',
      totalDebtUsdMillions:
        totalDebtUsd !== null ? roundField(totalDebtUsd / 1_000_000, 0) : '',
      cashAndSecuritiesUsdMillions:
        cashSecUsd !== null ? roundField(cashSecUsd / 1_000_000, 0) : '',
      // The market price remains a user-input placeholder, not a live quote.
      currentSharePriceUsd: '225.00',
      dilutedSharesMillions:
        dilutedShares !== null && dilutedShares > 0
          ? String(dilutedShares / 1_000_000)
          : '',
    },
  }
}

export function parseSecDcfFields(
  fields: SecDcfAssumptionFields,
  baseFiscalYear: number,
): SecDcfParseResult {
  const fieldErrors: Partial<Record<SecDcfFieldKey, string>> = {}

  const parseNumber = (
    key: SecDcfFieldKey,
    label: string,
    options: {
      min?: number
      max?: number
      strictlyPositive?: boolean
      asDecimal?: boolean
    } = {},
  ): number => {
    const raw = fields[key].trim()
    if (!raw) {
      fieldErrors[key] = `${label} is required.`
      return Number.NaN
    }
    const parsed = Number(raw)
    if (!Number.isFinite(parsed)) {
      fieldErrors[key] = `Enter a valid number for ${label.toLowerCase()}.`
      return Number.NaN
    }
    if (options.strictlyPositive && parsed <= 0) {
      fieldErrors[key] = `${label} must be greater than 0.`
      return Number.NaN
    }
    if (options.min !== undefined && parsed < options.min) {
      fieldErrors[key] = `${label} must be at least ${options.min}.`
      return Number.NaN
    }
    if (options.max !== undefined && parsed > options.max) {
      fieldErrors[key] = `${label} must be at most ${options.max}.`
      return Number.NaN
    }
    return options.asDecimal ? parsed / 100 : parsed
  }

  const assumptions: SecDcfAssumptions = {
    baseFiscalYear,
    baseRevenueUsdMillions: parseNumber(
      'baseRevenueUsdMillions',
      'Base revenue',
      { strictlyPositive: true },
    ),
    revenueGrowth: parseNumber('revenueGrowth', 'Revenue growth', {
      min: -50,
      max: 100,
      asDecimal: true,
    }),
    operatingMargin: parseNumber('operatingMargin', 'Operating margin', {
      min: -100,
      max: 100,
      asDecimal: true,
    }),
    taxRate: parseNumber('taxRate', 'Tax rate', {
      min: 0,
      max: 100,
      asDecimal: true,
    }),
    daPercentOfRevenue: parseNumber('daPercentOfRevenue', 'D&A % of revenue', {
      min: 0,
      max: 50,
      asDecimal: true,
    }),
    capexPercentOfRevenue: parseNumber(
      'capexPercentOfRevenue',
      'CapEx % of revenue',
      { min: 0, max: 100, asDecimal: true },
    ),
    workingCapitalPercentOfRevenue: parseNumber(
      'workingCapitalPercentOfRevenue',
      'Working capital % of revenue',
      { min: -50, max: 50, asDecimal: true },
    ),
    riskFreeRate: parseNumber('riskFreeRate', 'Risk-free rate', {
      min: 0,
      max: 25,
      asDecimal: true,
    }),
    beta: parseNumber('beta', 'Beta', { min: 0, max: 5 }),
    equityRiskPremium: parseNumber('equityRiskPremium', 'Equity risk premium', {
      min: 0,
      max: 25,
      asDecimal: true,
    }),
    costOfDebt: parseNumber('costOfDebt', 'Pre-tax cost of debt', {
      min: 0,
      max: 30,
      asDecimal: true,
    }),
    terminalGrowth: parseNumber('terminalGrowth', 'Terminal growth', {
      min: -5,
      max: 10,
      asDecimal: true,
    }),
    totalDebtUsdMillions: parseNumber('totalDebtUsdMillions', 'Total debt', {
      min: 0,
    }),
    cashAndSecuritiesUsdMillions: parseNumber(
      'cashAndSecuritiesUsdMillions',
      'Cash & marketable securities',
      { min: 0 },
    ),
    currentSharePriceUsd: parseNumber(
      'currentSharePriceUsd',
      'Current share price',
      { strictlyPositive: true },
    ),
    dilutedSharesMillions: parseNumber(
      'dilutedSharesMillions',
      'Diluted shares outstanding',
      { strictlyPositive: true },
    ),
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { valid: false, fieldErrors }
  }

  return { valid: true, assumptions }
}

function evaluateImpliedPrice(
  forecastUfcfs: ReadonlyArray<number>,
  wacc: number,
  terminalGrowth: number,
  totalDebtUsdMillions: number,
  cashAndSecuritiesUsdMillions: number,
  dilutedSharesMillions: number,
): number | 'Not meaningful' {
  if (
    !Number.isFinite(wacc) ||
    !Number.isFinite(terminalGrowth) ||
    wacc <= 0 ||
    terminalGrowth >= wacc ||
    dilutedSharesMillions <= 0
  ) {
    return 'Not meaningful'
  }

  let pvForecastSum = 0
  for (let i = 0; i < forecastUfcfs.length; i += 1) {
    pvForecastSum += forecastUfcfs[i] / Math.pow(1 + wacc, i + 1)
  }

  const finalUfcf = forecastUfcfs[forecastUfcfs.length - 1]
  const terminalValue =
    (finalUfcf * (1 + terminalGrowth)) / (wacc - terminalGrowth)
  const pvTerminalValue =
    terminalValue / Math.pow(1 + wacc, forecastUfcfs.length)
  const enterpriseValue = pvForecastSum + pvTerminalValue
  const equityValue =
    enterpriseValue - totalDebtUsdMillions + cashAndSecuritiesUsdMillions

  return equityValue / dilutedSharesMillions
}

export function calculateSecDcf(
  assumptions: SecDcfAssumptions,
): SecDcfCalculationResult {
  const errors: string[] = []

  const costOfEquity =
    assumptions.riskFreeRate +
    assumptions.beta * assumptions.equityRiskPremium
  const afterTaxCostOfDebt = assumptions.costOfDebt * (1 - assumptions.taxRate)
  const equityMarketValueUsdMillions =
    assumptions.currentSharePriceUsd * assumptions.dilutedSharesMillions
  const debtMarketValueUsdMillions = assumptions.totalDebtUsdMillions
  const totalCapital = equityMarketValueUsdMillions + debtMarketValueUsdMillions

  if (totalCapital <= 0 || !Number.isFinite(totalCapital)) {
    errors.push('Total capital (equity + debt) must be greater than 0.')
    return { valid: false, errors }
  }

  const equityWeight = equityMarketValueUsdMillions / totalCapital
  const debtWeight = debtMarketValueUsdMillions / totalCapital
  const wacc = costOfEquity * equityWeight + afterTaxCostOfDebt * debtWeight

  if (!Number.isFinite(wacc) || wacc <= 0) {
    errors.push('WACC must be greater than 0% to discount future cash flows.')
  }
  if (assumptions.terminalGrowth >= wacc) {
    errors.push(
      `Terminal growth (${(assumptions.terminalGrowth * 100).toFixed(2)}%) must be strictly less than WACC (${(wacc * 100).toFixed(2)}%).`,
    )
  }

  if (errors.length > 0) {
    return { valid: false, errors }
  }

  const forecastYears: SecDcfForecastYear[] = []
  let priorRevenue = assumptions.baseRevenueUsdMillions

  for (let period = 1; period <= 5; period += 1) {
    const revenueUsdMillions = priorRevenue * (1 + assumptions.revenueGrowth)
    const operatingIncomeUsdMillions =
      revenueUsdMillions * assumptions.operatingMargin
    const taxesUsdMillions = operatingIncomeUsdMillions * assumptions.taxRate
    const nopatUsdMillions = operatingIncomeUsdMillions - taxesUsdMillions
    const daUsdMillions = revenueUsdMillions * assumptions.daPercentOfRevenue
    const workingCapitalCashEffectUsdMillions =
      -revenueUsdMillions * assumptions.workingCapitalPercentOfRevenue
    const capexUsdMillions =
      revenueUsdMillions * assumptions.capexPercentOfRevenue
    const unleveredFreeCashFlowUsdMillions =
      nopatUsdMillions +
      daUsdMillions +
      workingCapitalCashEffectUsdMillions -
      capexUsdMillions
    const discountFactor = 1 / Math.pow(1 + wacc, period)
    const presentValueUsdMillions =
      unleveredFreeCashFlowUsdMillions * discountFactor

    forecastYears.push({
      period,
      fiscalYear: assumptions.baseFiscalYear + period,
      fiscalYearLabel: `FY${assumptions.baseFiscalYear + period}`,
      revenueUsdMillions,
      operatingIncomeUsdMillions,
      taxesUsdMillions,
      nopatUsdMillions,
      daUsdMillions,
      workingCapitalCashEffectUsdMillions,
      capexUsdMillions,
      unleveredFreeCashFlowUsdMillions,
      discountFactor,
      presentValueUsdMillions,
    })

    priorRevenue = revenueUsdMillions
  }

  const year5 = forecastYears[4]
  const terminalValueUsdMillions =
    (year5.unleveredFreeCashFlowUsdMillions *
      (1 + assumptions.terminalGrowth)) /
    (wacc - assumptions.terminalGrowth)
  const terminalValueDiscountFactor = year5.discountFactor
  const presentValueOfTerminalValueUsdMillions =
    terminalValueUsdMillions * terminalValueDiscountFactor
  const pvForecastTotal = forecastYears.reduce(
    (sum, year) => sum + year.presentValueUsdMillions,
    0,
  )
  const enterpriseValueUsdMillions =
    pvForecastTotal + presentValueOfTerminalValueUsdMillions
  const terminalValueShareOfEv: number | 'Not meaningful' =
    enterpriseValueUsdMillions > 0
      ? presentValueOfTerminalValueUsdMillions / enterpriseValueUsdMillions
      : 'Not meaningful'
  const equityValueUsdMillions =
    enterpriseValueUsdMillions -
    assumptions.totalDebtUsdMillions +
    assumptions.cashAndSecuritiesUsdMillions
  const impliedSharePriceUsd =
    equityValueUsdMillions / assumptions.dilutedSharesMillions
  const upsideDownsidePercent =
    impliedSharePriceUsd / assumptions.currentSharePriceUsd - 1

  const ufcfs = forecastYears.map(
    (year) => year.unleveredFreeCashFlowUsdMillions,
  )
  const terminalGrowthRates = SENSITIVITY_OFFSETS.map(
    (offset) => assumptions.terminalGrowth + offset,
  )
  const rows: SecDcfSensitivityRow[] = SENSITIVITY_OFFSETS.map(
    (waccOffset) => {
      const stepWacc = wacc + waccOffset
      return {
        wacc: stepWacc,
        impliedSharePrices: terminalGrowthRates.map((stepGrowth) =>
          evaluateImpliedPrice(
            ufcfs,
            stepWacc,
            stepGrowth,
            assumptions.totalDebtUsdMillions,
            assumptions.cashAndSecuritiesUsdMillions,
            assumptions.dilutedSharesMillions,
          ),
        ),
      }
    },
  )

  return {
    valid: true,
    output: {
      baseFiscalYear: assumptions.baseFiscalYear,
      costOfEquity,
      afterTaxCostOfDebt,
      equityMarketValueUsdMillions,
      debtMarketValueUsdMillions,
      equityWeight,
      debtWeight,
      wacc,
      forecastYears,
      terminalGrowth: assumptions.terminalGrowth,
      terminalValueUsdMillions,
      terminalValueDiscountFactor,
      presentValueOfTerminalValueUsdMillions,
      enterpriseValueUsdMillions,
      terminalValueShareOfEv,
      cashAndSecuritiesUsdMillions: assumptions.cashAndSecuritiesUsdMillions,
      totalDebtUsdMillions: assumptions.totalDebtUsdMillions,
      equityValueUsdMillions,
      impliedSharePriceUsd,
      currentSharePriceUsd: assumptions.currentSharePriceUsd,
      upsideDownsidePercent,
      sensitivity: { terminalGrowthRates, rows },
    },
  }
}

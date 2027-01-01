import type {
  SecDcfAssumptionFields,
  SecDcfFieldKey,
} from '../data/secDcf'
import type {
  SecMultiCompanyInstantSource,
  SecMultiCompanySource,
  SecMultiCompanyValuationInputsResponse,
} from '../types/secMultiCompany'

export type SecTickerDcfSource =
  | SecMultiCompanySource
  | SecMultiCompanyInstantSource

export interface SecTickerDcfDefaults {
  companyName: string
  fiscalYear: number
  periodEnd: string
  fields: SecDcfAssumptionFields
  sources: Record<SecDcfFieldKey, SecTickerDcfSource[]>
  missingItems: string[]
}

function fieldValue(value: number | null, divisor = 1): string {
  if (value === null) return ''
  const roundedValue = Number((value / divisor).toFixed(2))
  return Object.is(roundedValue, -0) ? '0' : String(roundedValue)
}

function percentageFieldValue(value: number | null): string {
  if (value === null) return ''
  const roundedValue = Number((value * 100).toFixed(2))
  return Object.is(roundedValue, -0) ? '0.00' : roundedValue.toFixed(2)
}

function ratio(numerator: number | null, denominator: number | null): number | null {
  if (
    numerator === null ||
    denominator === null ||
    denominator <= 0 ||
    !Number.isFinite(numerator / denominator)
  ) {
    return null
  }
  return numerator / denominator
}

function effectiveTaxRate(
  taxExpense: number | null,
  incomeBeforeTaxes: number | null,
): number | null {
  const rate = ratio(taxExpense, incomeBeforeTaxes)
  return rate !== null && rate >= 0 && rate <= 1 ? rate : null
}

function totalIfComplete(values: number[]): number | null {
  if (values.length === 0 || values.some((value) => !Number.isFinite(value))) {
    return null
  }
  const total = values.reduce((sum, value) => sum + value, 0)
  return Object.is(total, -0) ? 0 : total
}

function durationSource(
  source: SecMultiCompanySource | null,
): SecTickerDcfSource[] {
  return source ? [source] : []
}

function instantSource(
  source: SecMultiCompanyInstantSource | null,
): SecTickerDcfSource[] {
  return source ? [source] : []
}

export function buildSecTickerDcfDefaults(
  inputs: SecMultiCompanyValuationInputsResponse,
): SecTickerDcfDefaults {
  const revenue = inputs.revenue.value
  const operatingIncome = inputs.operatingIncome.value
  const taxRate = effectiveTaxRate(
    inputs.incomeTaxExpense.value,
    inputs.incomeBeforeTaxes.value,
  )
  const depreciationAndAmortization = inputs.depreciationAndAmortization.value
  const capitalExpenditures = inputs.capitalExpenditures.value
  const totalDebt =
    inputs.shortTermDebt.value === null || inputs.longTermDebt.value === null
      ? null
      : totalIfComplete([
          inputs.shortTermDebt.value,
          inputs.longTermDebt.value,
        ])
  const cashAndSecurities = totalIfComplete([
    inputs.cashAndCashEquivalents.value ?? Number.NaN,
    inputs.shortTermInvestments.value ?? Number.NaN,
    inputs.noncurrentMarketableSecurities.value ?? Number.NaN,
  ])
  const dilutedShares =
    inputs.dilutedShares.unit === 'shares' &&
    inputs.dilutedShares.value !== null &&
    inputs.dilutedShares.value > 0
      ? inputs.dilutedShares.value
      : null
  const operatingMargin = ratio(operatingIncome, revenue)
  const daPercentOfRevenue = ratio(depreciationAndAmortization, revenue)
  const capexPercentOfRevenue =
    capitalExpenditures === null || revenue === null || revenue <= 0
      ? null
      : Math.abs(capitalExpenditures) / revenue

  const sources: Record<SecDcfFieldKey, SecTickerDcfSource[]> = {
    currentSharePriceUsd: [],
    dilutedSharesMillions: durationSource(inputs.dilutedShares.source),
    baseRevenueUsdMillions: durationSource(inputs.revenue.source),
    revenueGrowth: [],
    operatingMargin: [
      ...durationSource(inputs.operatingIncome.source),
      ...durationSource(inputs.revenue.source),
    ],
    taxRate: [
      ...durationSource(inputs.incomeTaxExpense.source),
      ...durationSource(inputs.incomeBeforeTaxes.source),
    ],
    daPercentOfRevenue: [
      ...durationSource(inputs.depreciationAndAmortization.source),
      ...durationSource(inputs.revenue.source),
    ],
    capexPercentOfRevenue: [
      ...durationSource(inputs.capitalExpenditures.source),
      ...durationSource(inputs.revenue.source),
    ],
    workingCapitalPercentOfRevenue: [],
    riskFreeRate: [],
    beta: [],
    equityRiskPremium: [],
    costOfDebt: [],
    terminalGrowth: [],
    totalDebtUsdMillions: [
      ...inputs.shortTermDebt.components.map((component) => component.source),
      ...inputs.longTermDebt.components.map((component) => component.source),
    ],
    cashAndSecuritiesUsdMillions: [
      ...instantSource(inputs.cashAndCashEquivalents.source),
      ...instantSource(inputs.shortTermInvestments.source),
      ...instantSource(inputs.noncurrentMarketableSecurities.source),
    ],
  }

  const fields: SecDcfAssumptionFields = {
    currentSharePriceUsd: '',
    dilutedSharesMillions:
      dilutedShares === null ? '' : fieldValue(dilutedShares, 1_000_000),
    baseRevenueUsdMillions: fieldValue(revenue, 1_000_000),
    revenueGrowth: '',
    operatingMargin: percentageFieldValue(operatingMargin),
    taxRate: percentageFieldValue(taxRate),
    daPercentOfRevenue: percentageFieldValue(daPercentOfRevenue),
    capexPercentOfRevenue: percentageFieldValue(capexPercentOfRevenue),
    workingCapitalPercentOfRevenue: '',
    riskFreeRate: '',
    beta: '',
    equityRiskPremium: '',
    costOfDebt: '',
    terminalGrowth: '',
    totalDebtUsdMillions: fieldValue(totalDebt, 1_000_000),
    cashAndSecuritiesUsdMillions: fieldValue(cashAndSecurities, 1_000_000),
  }

  const missingItems: string[] = []
  if (revenue === null || revenue <= 0) missingItems.push('Revenue')
  if (operatingIncome === null) missingItems.push('Operating income')
  if (taxRate === null) missingItems.push('Effective tax rate')
  if (depreciationAndAmortization === null) {
    missingItems.push('Depreciation and amortization')
  }
  if (capitalExpenditures === null) missingItems.push('Capital expenditures')
  if (totalDebt === null) missingItems.push('Complete short- and long-term debt')
  if (cashAndSecurities === null) {
    missingItems.push('Cash and all marketable securities')
  }
  if (dilutedShares === null) {
    missingItems.push('Weighted-average diluted shares')
  }

  return {
    companyName: inputs.companyName,
    fiscalYear: inputs.fiscalYear,
    periodEnd: inputs.periodEnd,
    fields,
    sources,
    missingItems,
  }
}

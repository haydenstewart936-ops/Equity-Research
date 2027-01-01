import {
  formatSecDate,
  type SecDisplayUnit,
} from './secIncomeStatement'
import type {
  SecAaplBalanceSheetResponse,
  SecAaplCashFlowStatementResponse,
} from '../types/sec'

export interface SecBalanceSheetChartPoint {
  fiscalYear: number
  fiscalYearLabel: string
  periodEndLabel: string
  cashAndSecurities: number | null
  totalDebt: number | null
}

export interface SecCashFlowChartPoint {
  fiscalYear: number
  fiscalYearLabel: string
  periodEndLabel: string
  operatingCashFlow: number | null
  capex: number | null
  freeCashFlow: number | null
}

function sumOrNull(
  values: ReadonlyArray<number | null | undefined>,
): number | null {
  let total = 0
  for (const value of values) {
    if (value === null || value === undefined || !Number.isFinite(value)) {
      return null
    }
    total += value
  }
  return total
}

function scaleUsdOrNull(
  value: number | null | undefined,
  unit: SecDisplayUnit,
): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return null
  }

  const divisor = unit === 'billions' ? 1_000_000_000 : 1_000_000
  const rounded = Math.round((value / divisor) * 100) / 100
  return rounded === 0 ? 0 : rounded
}

function sortRecentYears<T extends { periodEnd: string }>(years: T[]): T[] {
  return [...years]
    .sort((left, right) => left.periodEnd.localeCompare(right.periodEnd))
    .slice(-5)
}

export function buildSecBalanceSheetChartData(
  response: SecAaplBalanceSheetResponse,
  unit: SecDisplayUnit = 'billions',
): SecBalanceSheetChartPoint[] {
  return sortRecentYears(response.years).map((year) => {
    const cashAndSecurities = sumOrNull([
      year.cashAndCashEquivalents.value,
      year.currentMarketableSecurities.value,
      year.noncurrentMarketableSecurities.value,
    ])
    const totalDebt = sumOrNull([
      year.commercialPaper.value,
      year.currentTermDebt.value,
      year.noncurrentTermDebt.value,
    ])

    return {
      fiscalYear: year.fiscalYear,
      fiscalYearLabel: `FY${year.fiscalYear}`,
      periodEndLabel: formatSecDate(year.periodEnd),
      cashAndSecurities: scaleUsdOrNull(cashAndSecurities, unit),
      totalDebt: scaleUsdOrNull(totalDebt, unit),
    }
  })
}

export function buildSecCashFlowChartData(
  response: SecAaplCashFlowStatementResponse,
  unit: SecDisplayUnit = 'billions',
): SecCashFlowChartPoint[] {
  return sortRecentYears(response.years).map((year) => {
    const operatingCashFlow = year.netCashFromOperatingActivities.value
    const capex = year.propertyPlantAndEquipmentPurchases.value
    // Do not subtract: propertyPlantAndEquipmentPurchases is already negative.
    const freeCashFlow = sumOrNull([operatingCashFlow, capex])

    return {
      fiscalYear: year.fiscalYear,
      fiscalYearLabel: `FY${year.fiscalYear}`,
      periodEndLabel: formatSecDate(year.periodEnd),
      operatingCashFlow: scaleUsdOrNull(operatingCashFlow, unit),
      capex: scaleUsdOrNull(capex, unit),
      freeCashFlow: scaleUsdOrNull(freeCashFlow, unit),
    }
  })
}

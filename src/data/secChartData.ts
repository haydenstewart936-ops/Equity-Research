import {
  formatSecDate,
  type SecDisplayUnit,
} from './secIncomeStatement'
import { scaleUsdOrNull, sortRecentYears, sumOrNull } from './secShared'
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

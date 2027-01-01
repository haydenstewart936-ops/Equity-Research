import {
  formatSecDate,
  type SecDisplayUnit,
} from './secIncomeStatement'
import { scaleUsdOrNull, sortRecentYears, sumOrNull } from './secShared'
import type {
  SecMultiCompanyBalanceSheetResponse,
  SecMultiCompanyCashFlowResponse,
} from '../types/secMultiCompany'

export interface SecMultiCompanyBalanceSheetChartPoint {
  fiscalYear: number
  fiscalYearLabel: string
  periodEndLabel: string
  cashAndShortTermInvestments: number | null
  totalDebt: number | null
}

export interface SecMultiCompanyCashFlowChartPoint {
  fiscalYear: number
  fiscalYearLabel: string
  periodEndLabel: string
  operatingCashFlow: number | null
  capex: number | null
  freeCashFlow: number | null
}

export function buildSecMultiCompanyBalanceSheetChartData(
  response: SecMultiCompanyBalanceSheetResponse,
  unit: SecDisplayUnit = 'billions',
): SecMultiCompanyBalanceSheetChartPoint[] {
  return sortRecentYears(response.years).map((year) => {
    const cashAndShortTermInvestments = sumOrNull([
      year.cashAndCashEquivalents.value,
      year.shortTermInvestments.value,
    ])
    const totalDebt = sumOrNull([
      year.shortTermDebt.value,
      year.longTermDebt.value,
    ])

    return {
      fiscalYear: year.fiscalYear,
      fiscalYearLabel: `FY${year.fiscalYear}`,
      periodEndLabel: formatSecDate(year.periodEnd),
      cashAndShortTermInvestments: scaleUsdOrNull(
        cashAndShortTermInvestments,
        unit,
      ),
      totalDebt: scaleUsdOrNull(totalDebt, unit),
    }
  })
}

export function buildSecMultiCompanyCashFlowChartData(
  response: SecMultiCompanyCashFlowResponse,
  unit: SecDisplayUnit = 'billions',
): SecMultiCompanyCashFlowChartPoint[] {
  return sortRecentYears(response.years).map((year) => {
    const operatingCashFlow = year.operatingCashFlow.value
    const capex = year.capitalExpenditures.value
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

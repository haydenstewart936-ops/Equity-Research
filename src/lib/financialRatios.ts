import type { CompanyFinancialData } from '../types/financials'

export type RatioResult = number | 'N/M' | 'N/A'

export interface AnnualFinancialRatios {
  fiscalYear: number
  fiscalYearLabel: string
  revenueGrowth: RatioResult
  grossMargin: RatioResult
  operatingMargin: RatioResult
  netMargin: RatioResult
  dilutedEpsUsdPerShare: RatioResult
  freeCashFlowUsdMillions: number
  debtToEquity: RatioResult
  returnOnEquity: RatioResult
  returnOnInvestedCapital: RatioResult
}

function divideWhenMeaningful(numerator: number, denominator: number): RatioResult {
  if (
    !Number.isFinite(numerator) ||
    !Number.isFinite(denominator) ||
    denominator <= 0
  ) {
    return 'N/M'
  }

  return numerator / denominator
}

function investedCapital(
  shortTermDebt: number,
  longTermDebt: number,
  equity: number,
  cash: number,
): number {
  return shortTermDebt + longTermDebt + equity - cash
}

export function calculateFinancialRatios(
  company: CompanyFinancialData,
): AnnualFinancialRatios[] {
  return company.annualFinancials.map((year, index) => {
    const previousYear = company.annualFinancials[index - 1]
    const previousBalanceSheet =
      index === 0
        ? company.openingBalanceSheet.balanceSheet
        : previousYear.balanceSheet
    const income = year.incomeStatement
    const balance = year.balanceSheet
    const cashFlow = year.cashFlowStatement

    const currentDebt = balance.shortTermDebt + balance.longTermDebt
    const averageEquity =
      (previousBalanceSheet.totalShareholdersEquity + balance.totalShareholdersEquity) /
      2
    const previousInvestedCapital = investedCapital(
      previousBalanceSheet.shortTermDebt,
      previousBalanceSheet.longTermDebt,
      previousBalanceSheet.totalShareholdersEquity,
      previousBalanceSheet.cashAndCashEquivalents,
    )
    const currentInvestedCapital = investedCapital(
      balance.shortTermDebt,
      balance.longTermDebt,
      balance.totalShareholdersEquity,
      balance.cashAndCashEquivalents,
    )
    const averageInvestedCapital =
      (previousInvestedCapital + currentInvestedCapital) / 2

    let returnOnInvestedCapital: RatioResult = 'N/M'
    if (income.incomeBeforeTaxes > 0) {
      const taxRate = -income.incomeTaxExpense / income.incomeBeforeTaxes
      if (Number.isFinite(taxRate) && taxRate >= 0 && taxRate <= 1) {
        const nopat = income.operatingIncome * (1 - taxRate)
        returnOnInvestedCapital = divideWhenMeaningful(
          nopat,
          averageInvestedCapital,
        )
      }
    }

    return {
      fiscalYear: year.fiscalYear,
      fiscalYearLabel: year.fiscalYearLabel,
      revenueGrowth: previousYear
        ? divideWhenMeaningful(
            income.revenue - previousYear.incomeStatement.revenue,
            previousYear.incomeStatement.revenue,
          )
        : 'N/A',
      grossMargin: divideWhenMeaningful(income.grossProfit, income.revenue),
      operatingMargin: divideWhenMeaningful(income.operatingIncome, income.revenue),
      netMargin: divideWhenMeaningful(income.netIncome, income.revenue),
      dilutedEpsUsdPerShare: divideWhenMeaningful(
        income.netIncome,
        year.dilutedSharesOutstandingMillions,
      ),
      freeCashFlowUsdMillions:
        cashFlow.netCashFromOperatingActivities + cashFlow.capitalExpenditures,
      debtToEquity: divideWhenMeaningful(currentDebt, balance.totalShareholdersEquity),
      returnOnEquity: divideWhenMeaningful(income.netIncome, averageEquity),
      returnOnInvestedCapital,
    }
  })
}

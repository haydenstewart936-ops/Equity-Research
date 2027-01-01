import { describe, expect, it } from 'vitest'
import { sampleCompany } from '../data/sampleCompany'
import { sampleCompanies } from '../data/sampleCompanies'
import {
  calculateFinancialRatios,
  type RatioResult,
} from './financialRatios'
import type {
  CompanyFinancialData,
  IncomeStatement,
} from '../types/financials'

interface HandCheckedYear {
  fiscalYear: number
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

function expectRatio(actual: RatioResult, expected: RatioResult) {
  if (typeof expected === 'number') {
    expect(typeof actual).toBe('number')
    if (typeof actual === 'number') expect(actual).toBeCloseTo(expected, 4)
    return
  }

  expect(actual).toBe(expected)
}

function withYearOneIncomeOverrides(
  overrides: Partial<IncomeStatement>,
): CompanyFinancialData {
  return {
    ...sampleCompany,
    annualFinancials: sampleCompany.annualFinancials.map((year, index) =>
      index === 0
        ? { ...year, incomeStatement: { ...year.incomeStatement, ...overrides } }
        : year,
    ),
  }
}

describe('calculateFinancialRatios', () => {
  it('matches hand-checked ratios and cash flow for every fiscal year', () => {
    const expected: HandCheckedYear[] = [
      {
        fiscalYear: 2021,
        revenueGrowth: 'N/A', // No FY 2020 income statement revenue is available.
        grossMargin: 0.45, // 90 gross profit / 200 revenue = 0.45.
        operatingMargin: 0.2, // 40 operating income / 200 revenue = 0.20.
        netMargin: 0.14, // 28 net income / 200 revenue = 0.14.
        dilutedEpsUsdPerShare: 1.4, // 28 net income / 20 million shares = $1.40/share.
        freeCashFlowUsdMillions: 21, // 36 operating cash flow + (-15) capital expenditures = 21.
        debtToEquity: 0.8818, // (22 short-term + 75 long-term debt) / 110 equity = 0.8818.
        returnOnEquity: 0.28, // 28 net income / ((90 opening + 110 ending equity) / 2) = 0.28.
        returnOnInvestedCapital: 0.223, // (40 × (1 - 7/35)) / ((140 opening + 147 ending invested capital) / 2) ≈ 0.2230.
      },
      {
        fiscalYear: 2022,
        revenueGrowth: 0.1, // 220 revenue / 200 prior revenue - 1 = 0.10.
        grossMargin: 0.4545, // 100 gross profit / 220 revenue ≈ 0.4545.
        operatingMargin: 0.2, // 44 operating income / 220 revenue = 0.20.
        netMargin: 0.1409, // 31 net income / 220 revenue ≈ 0.1409.
        dilutedEpsUsdPerShare: 1.5196, // 31 net income / 20.4 million shares ≈ $1.5196/share.
        freeCashFlowUsdMillions: 20, // 38 operating cash flow + (-18) capital expenditures = 20.
        debtToEquity: 0.687, // (20 short-term + 70 long-term debt) / 131 equity ≈ 0.6870.
        returnOnEquity: 0.2573, // 31 net income / ((110 prior + 131 ending equity) / 2) ≈ 0.2573.
        returnOnInvestedCapital: 0.22934, // (44 × (1 - 8/39)) / ((147 prior + 158 ending invested capital) / 2) ≈ 0.22934.
      },
      {
        fiscalYear: 2023,
        revenueGrowth: 0.1364, // 250 revenue / 220 prior revenue - 1 ≈ 0.1364.
        grossMargin: 0.46, // 115 gross profit / 250 revenue = 0.46.
        operatingMargin: 0.212, // 53 operating income / 250 revenue = 0.212.
        netMargin: 0.148, // 37 net income / 250 revenue = 0.148.
        dilutedEpsUsdPerShare: 1.7788, // 37 net income / 20.8 million shares ≈ $1.7788/share.
        freeCashFlowUsdMillions: 25, // 50 operating cash flow + (-25) capital expenditures = 25.
        debtToEquity: 0.7372, // (25 short-term + 90 long-term debt) / 156 equity ≈ 0.7372.
        returnOnEquity: 0.2578, // 37 net income / ((131 prior + 156 ending equity) / 2) ≈ 0.2578.
        returnOnInvestedCapital: 0.2544, // (53 × (1 - 10/47)) / ((158 prior + 170 ending invested capital) / 2) ≈ 0.2544.
      },
      {
        fiscalYear: 2024,
        revenueGrowth: 0.12, // 280 revenue / 250 prior revenue - 1 = 0.12.
        grossMargin: 0.4643, // 130 gross profit / 280 revenue ≈ 0.4643.
        operatingMargin: 0.2179, // 61 operating income / 280 revenue ≈ 0.2179.
        netMargin: 0.1536, // 43 net income / 280 revenue ≈ 0.1536.
        dilutedEpsUsdPerShare: 2.0379, // 43 net income / 21.1 million shares ≈ $2.0379/share.
        freeCashFlowUsdMillions: 36, // 56 operating cash flow + (-20) capital expenditures = 36.
        debtToEquity: 0.5676, // (20 short-term + 85 long-term debt) / 185 equity ≈ 0.5676.
        returnOnEquity: 0.2522, // 43 net income / ((156 prior + 185 ending equity) / 2) ≈ 0.2522.
        returnOnInvestedCapital: 0.28, // (61 × (1 - 11/54)) / ((170 prior + 177 ending invested capital) / 2) ≈ 0.2800.
      },
      {
        fiscalYear: 2025,
        revenueGrowth: 0.1071, // 310 revenue / 280 prior revenue - 1 ≈ 0.1071.
        grossMargin: 0.4677, // 145 gross profit / 310 revenue ≈ 0.4677.
        operatingMargin: 0.2258, // 70 operating income / 310 revenue ≈ 0.2258.
        netMargin: 0.1613, // 50 net income / 310 revenue ≈ 0.1613.
        dilutedEpsUsdPerShare: 2.3256, // 50 net income / 21.5 million shares ≈ $2.3256/share.
        freeCashFlowUsdMillions: 36, // 60 operating cash flow + (-24) capital expenditures = 36.
        debtToEquity: 0.4475, // (18 short-term + 80 long-term debt) / 219 equity ≈ 0.4475.
        returnOnEquity: 0.2475, // 50 net income / ((185 prior + 219 ending equity) / 2) ≈ 0.2475.
        returnOnInvestedCapital: 0.3019, // (70 × (1 - 13/63)) / ((177 prior + 191 ending invested capital) / 2) ≈ 0.3019.
      },
    ]

    const actual = calculateFinancialRatios(sampleCompany)
    expect(actual).toHaveLength(expected.length)

    for (const [index, expectedYear] of expected.entries()) {
      const actualYear = actual[index]
      expect(actualYear.fiscalYear).toBe(expectedYear.fiscalYear)
      expectRatio(actualYear.revenueGrowth, expectedYear.revenueGrowth)
      expectRatio(actualYear.grossMargin, expectedYear.grossMargin)
      expectRatio(actualYear.operatingMargin, expectedYear.operatingMargin)
      expectRatio(actualYear.netMargin, expectedYear.netMargin)
      expectRatio(actualYear.dilutedEpsUsdPerShare, expectedYear.dilutedEpsUsdPerShare)
      expect(actualYear.freeCashFlowUsdMillions).toBe(expectedYear.freeCashFlowUsdMillions)
      expectRatio(actualYear.debtToEquity, expectedYear.debtToEquity)
      expectRatio(actualYear.returnOnEquity, expectedYear.returnOnEquity)
      expectRatio(actualYear.returnOnInvestedCapital, expectedYear.returnOnInvestedCapital)
    }
  })

  it('keeps valid negative growth, loss, EPS, ROE, and free cash flow negative', () => {
    const negativeCase: CompanyFinancialData = {
      ...sampleCompany,
      annualFinancials: sampleCompany.annualFinancials.map((year, index) => {
        if (index === 0) {
          return {
            ...year,
            incomeStatement: { ...year.incomeStatement, netIncome: -10 },
            cashFlowStatement: {
              ...year.cashFlowStatement,
              netIncome: -10,
              netCashFromOperatingActivities: -2,
            },
          }
        }
        if (index === 1) {
          return {
            ...year,
            incomeStatement: { ...year.incomeStatement, revenue: 180 },
          }
        }
        return year
      }),
    }
    const ratios = calculateFinancialRatios(negativeCase)

    expect(ratios[0].netMargin).toBe(-0.05) // -10 net income / 200 revenue = -0.05.
    expect(ratios[0].dilutedEpsUsdPerShare).toBe(-0.5) // -10 net income / 20 million shares = -$0.50/share.
    expect(ratios[0].freeCashFlowUsdMillions).toBe(-17) // -2 operating cash flow + (-15) capex = -17.
    expect(ratios[0].returnOnEquity).toBe(-0.1) // -10 net income / 100 average equity = -0.10.
    expect(ratios[1].revenueGrowth).toBe(-0.1) // 180 revenue / 200 prior revenue - 1 = -0.10.
  })

  it('returns N/M for zero or misleading denominators', () => {
    const zeroBalanceSheet = (balanceSheet: CompanyFinancialData['openingBalanceSheet']['balanceSheet']) => ({
      ...balanceSheet,
      cashAndCashEquivalents: 0,
      shortTermDebt: 0,
      longTermDebt: 0,
      totalShareholdersEquity: 0,
    })
    const zeroDenominatorCase: CompanyFinancialData = {
      ...sampleCompany,
      openingBalanceSheet: {
        ...sampleCompany.openingBalanceSheet,
        balanceSheet: zeroBalanceSheet(sampleCompany.openingBalanceSheet.balanceSheet),
      },
      annualFinancials: sampleCompany.annualFinancials.map((year, index) =>
        index === 0
          ? {
              ...year,
              dilutedSharesOutstandingMillions: 0,
              incomeStatement: { ...year.incomeStatement, revenue: 0 },
              balanceSheet: zeroBalanceSheet(year.balanceSheet),
            }
          : year,
      ),
    }
    const ratios = calculateFinancialRatios(zeroDenominatorCase)

    expect(ratios[0].grossMargin).toBe('N/M') // Gross profit / 0 revenue has no meaning.
    expect(ratios[0].operatingMargin).toBe('N/M') // Operating income / 0 revenue has no meaning.
    expect(ratios[0].netMargin).toBe('N/M') // Net income / 0 revenue has no meaning.
    expect(ratios[0].dilutedEpsUsdPerShare).toBe('N/M') // Net income / 0 shares is undefined.
    expect(ratios[0].debtToEquity).toBe('N/M') // Debt / 0 equity is undefined.
    expect(ratios[0].returnOnEquity).toBe('N/M') // Net income / ((0 + 0) / 2) is undefined.
    expect(ratios[0].returnOnInvestedCapital).toBe('N/M') // Average invested capital is (0 + 0) / 2 = 0.
    expect(ratios[1].revenueGrowth).toBe('N/M') // FY 2022 growth uses 0 FY 2021 revenue as its denominator.
  })

  it('returns N/M for ROIC when pre-tax income or tax rate is invalid', () => {
    expect(
      calculateFinancialRatios(withYearOneIncomeOverrides({ incomeBeforeTaxes: 0 }))[0]
        .returnOnInvestedCapital,
    ).toBe('N/M') // A zero pre-tax denominator cannot produce an effective tax rate.
    expect(
      calculateFinancialRatios(withYearOneIncomeOverrides({ incomeBeforeTaxes: -1 }))[0]
        .returnOnInvestedCapital,
    ).toBe('N/M') // Negative pre-tax income makes this ROIC tax adjustment misleading.
    expect(
      calculateFinancialRatios(withYearOneIncomeOverrides({ incomeTaxExpense: 1 }))[0]
        .returnOnInvestedCapital,
    ).toBe('N/M') // -1 tax expense / 35 pre-tax income is below 0%.
    expect(
      calculateFinancialRatios(withYearOneIncomeOverrides({ incomeTaxExpense: -36 }))[0]
        .returnOnInvestedCapital,
    ).toBe('N/M') // 36 tax expense / 35 pre-tax income is above 100%.
  })

  it('keeps meaningful losses negative and shows N/M for Kestrel ratios without sensible denominators', () => {
    const kestrel = sampleCompanies.find((company) => company.ticker === 'KHRB')
    expect(kestrel).toBeDefined()
    if (!kestrel) return

    const fy2021 = calculateFinancialRatios(kestrel)[0]
    expect(fy2021.netMargin).toBe(-0.05) // -6 net income / 120 revenue = -5%.
    expect(fy2021.dilutedEpsUsdPerShare).toBe(-0.2) // -6 net income / 30 million shares = -$0.20/share.
    expect(fy2021.debtToEquity).toBe('N/M') // 160 debt / -6 equity is not a meaningful leverage ratio.
    expect(fy2021.returnOnEquity).toBe('N/M') // Average equity is (0 opening - 6 ending) / 2 = -3.
    expect(fy2021.returnOnInvestedCapital).toBe('N/M') // FY 2021 pre-tax income is -6, so its tax rate is not meaningful.
  })
})

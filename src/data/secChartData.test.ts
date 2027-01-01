import { describe, expect, it } from 'vitest'
import {
  buildSecBalanceSheetChartData,
  buildSecCashFlowChartData,
} from './secChartData'
import type {
  SecAaplBalanceSheetResponse,
  SecAaplCashFlowStatementResponse,
  SecAnnualBalanceSheet,
  SecAnnualCashFlowStatement,
  SecBalanceSheetValue,
  SecCashFlowStatementValue,
} from '../types/sec'

function bsVal(value: number | null): SecBalanceSheetValue {
  return { value, unit: value === null ? null : 'USD', source: null }
}

function cfVal(value: number | null): SecCashFlowStatementValue {
  return { value, unit: value === null ? null : 'USD', source: null }
}

function makeBalanceSheetYear(
  fiscalYear: number,
  periodEnd: string,
): SecAnnualBalanceSheet {
  return {
    fiscalYear,
    periodEnd,
    cashAndCashEquivalents: bsVal(36_305_000_000),
    currentMarketableSecurities: bsVal(20_417_000_000),
    accountsReceivable: bsVal(43_817_000_000),
    vendorNontradeReceivables: bsVal(39_896_000_000),
    inventory: bsVal(14_541_000_000),
    otherCurrentAssets: bsVal(18_881_000_000),
    totalCurrentAssets: bsVal(173_857_000_000),
    noncurrentMarketableSecurities: bsVal(80_213_000_000),
    propertyPlantAndEquipment: bsVal(50_000_000_000),
    noncurrentIntangibleAssets: bsVal(null),
    otherNoncurrentAssets: bsVal(null),
    totalNoncurrentAssets: bsVal(230_691_000_000),
    totalAssets: bsVal(404_548_000_000),
    accountsPayable: bsVal(60_000_000_000),
    otherCurrentLiabilities: bsVal(40_000_000_000),
    deferredRevenue: bsVal(8_000_000_000),
    commercialPaper: bsVal(1_997_000_000),
    currentTermDebt: bsVal(9_906_000_000),
    totalCurrentLiabilities: bsVal(169_915_000_000),
    noncurrentTermDebt: bsVal(68_208_000_000),
    otherNoncurrentLiabilities: bsVal(40_000_000_000),
    totalNoncurrentLiabilities: bsVal(108_208_000_000),
    totalLiabilities: bsVal(292_455_000_000),
    commonStockAndAdditionalPaidInCapital: bsVal(85_000_000_000),
    retainedEarnings: bsVal(30_000_000_000),
    accumulatedOtherComprehensiveIncomeLoss: bsVal(-2_907_000_000),
    totalShareholdersEquity: bsVal(112_093_000_000),
    totalLiabilitiesAndStockholdersEquity: bsVal(404_548_000_000),
  }
}

function makeCashFlowYear(
  fiscalYear: number,
  periodEnd: string,
): SecAnnualCashFlowStatement {
  return {
    fiscalYear,
    periodEnd,
    netIncome: cfVal(132_175_000_000),
    depreciationAndAmortization: cfVal(12_000_000_000),
    shareBasedCompensation: cfVal(11_000_000_000),
    otherNoncashAdjustments: cfVal(-2_000_000_000),
    accountsReceivableChange: cfVal(-3_994_000_000),
    vendorNontradeReceivablesChange: cfVal(-1_000_000_000),
    inventoryChange: cfVal(-500_000_000),
    otherOperatingAssetsChange: cfVal(null),
    accountsPayableChange: cfVal(1_500_000_000),
    otherOperatingLiabilitiesChange: cfVal(-4_084_000_000),
    netCashFromOperatingActivities: cfVal(145_097_000_000),
    marketableSecuritiesPurchases: cfVal(-54_945_000_000),
    marketableSecuritiesMaturities: cfVal(30_000_000_000),
    marketableSecuritiesSales: cfVal(18_000_000_000),
    propertyPlantAndEquipmentPurchases: cfVal(-9_041_000_000),
    otherInvestingActivities: cfVal(-335_000_000),
    netCashFromInvestingActivities: cfVal(-17_280_000_000),
    taxWithholdingPaymentsForEquityAwards: cfVal(-6_793_000_000),
    dividendsPaid: cfVal(-15_721_000_000),
    shareRepurchases: cfVal(-90_000_000_000),
    proceedsFromLongTermDebt: cfVal(0),
    repaymentsOfLongTermDebt: cfVal(-10_000_000_000),
    shortTermDebtNetChangeMoreThanThreeMonths: cfVal(0),
    shortTermDebtNetChangeThreeMonthsOrLess: cfVal(-3_000_000_000),
    otherFinancingActivities: cfVal(-1_932_000_000),
    netCashFromFinancingActivities: cfVal(-127_446_000_000),
    netChangeInCash: cfVal(371_000_000),
  }
}

describe('buildSecBalanceSheetChartData', () => {
  it('computes hand-checked Apple FY2026 cash & securities vs total debt in millions and billions', () => {
    const response: SecAaplBalanceSheetResponse = {
      ticker: 'AAPL',
      cik: '0000320193',
      companyName: 'Apple Inc.',
      years: [makeBalanceSheetYear(2026, '2026-09-26')],
    }

    // Hand-checked FY2026:
    // Cash & securities = 36,305 + 20,417 + 80,213 = 136,935M (136.94B)
    // Total debt        = 1,997 + 9,906 + 68,208   = 80,111M  (80.11B)
    expect(buildSecBalanceSheetChartData(response, 'millions')).toEqual([
      {
        fiscalYear: 2026,
        fiscalYearLabel: 'FY2026',
        periodEndLabel: 'Sep 26, 2026',
        cashAndSecurities: 136935,
        totalDebt: 80111,
      },
    ])
    expect(buildSecBalanceSheetChartData(response, 'billions')).toEqual([
      {
        fiscalYear: 2026,
        fiscalYearLabel: 'FY2026',
        periodEndLabel: 'Sep 26, 2026',
        cashAndSecurities: 136.94,
        totalDebt: 80.11,
      },
    ])
  })

  it('preserves null (never 0) when any required input is missing and normalizes -0', () => {
    const missing = makeBalanceSheetYear(2025, '2025-09-27')
    missing.noncurrentMarketableSecurities = bsVal(null)
    missing.commercialPaper = bsVal(null)

    const tinyNegative = makeBalanceSheetYear(2026, '2026-09-26')
    tinyNegative.cashAndCashEquivalents = bsVal(-1)
    tinyNegative.currentMarketableSecurities = bsVal(0)
    tinyNegative.noncurrentMarketableSecurities = bsVal(0)
    tinyNegative.commercialPaper = bsVal(0)
    tinyNegative.currentTermDebt = bsVal(0)
    tinyNegative.noncurrentTermDebt = bsVal(0)

    const response: SecAaplBalanceSheetResponse = {
      ticker: 'AAPL',
      cik: '0000320193',
      companyName: 'Apple Inc.',
      years: [tinyNegative, missing],
    }

    const chartData = buildSecBalanceSheetChartData(response, 'billions')
    expect(chartData[0].cashAndSecurities).toBeNull()
    expect(chartData[0].totalDebt).toBeNull()
    expect(Object.is(chartData[1].cashAndSecurities, 0)).toBe(true)
    expect(Object.is(chartData[1].totalDebt, 0)).toBe(true)
  })

  it('caps to the five most recent fiscal years sorted ascending', () => {
    const years = [2026, 2020, 2024, 2021, 2025, 2022, 2023].map((year) =>
      makeBalanceSheetYear(year, `${year}-09-26`),
    )
    const response: SecAaplBalanceSheetResponse = {
      ticker: 'AAPL',
      cik: '0000320193',
      companyName: 'Apple Inc.',
      years,
    }

    expect(
      buildSecBalanceSheetChartData(response, 'billions').map(
        (point) => point.fiscalYearLabel,
      ),
    ).toEqual(['FY2022', 'FY2023', 'FY2024', 'FY2025', 'FY2026'])
  })
})

describe('buildSecCashFlowChartData', () => {
  it('computes hand-checked Apple FY2026 OCF, CapEx, and FCF in millions and billions', () => {
    const response: SecAaplCashFlowStatementResponse = {
      ticker: 'AAPL',
      cik: '0000320193',
      companyName: 'Apple Inc.',
      years: [makeCashFlowYear(2026, '2026-09-26')],
    }

    // Hand-checked FY2026:
    // OCF   =  145,097M ( 145.10B)
    // CapEx =   -9,041M (  -9.04B)
    // FCF   =  136,056M ( 136.06B) = 145,097 + (-9,041)
    expect(buildSecCashFlowChartData(response, 'millions')).toEqual([
      {
        fiscalYear: 2026,
        fiscalYearLabel: 'FY2026',
        periodEndLabel: 'Sep 26, 2026',
        operatingCashFlow: 145097,
        capex: -9041,
        freeCashFlow: 136056,
      },
    ])
    expect(buildSecCashFlowChartData(response, 'billions')).toEqual([
      {
        fiscalYear: 2026,
        fiscalYearLabel: 'FY2026',
        periodEndLabel: 'Sep 26, 2026',
        operatingCashFlow: 145.1,
        capex: -9.04,
        freeCashFlow: 136.06,
      },
    ])
  })

  it('preserves null (never 0) when OCF or CapEx is missing and normalizes -0', () => {
    const missingCapex = makeCashFlowYear(2025, '2025-09-27')
    missingCapex.propertyPlantAndEquipmentPurchases = cfVal(null)

    const tinyNegatives = makeCashFlowYear(2026, '2026-09-26')
    tinyNegatives.netCashFromOperatingActivities = cfVal(0)
    tinyNegatives.propertyPlantAndEquipmentPurchases = cfVal(-1)

    const response: SecAaplCashFlowStatementResponse = {
      ticker: 'AAPL',
      cik: '0000320193',
      companyName: 'Apple Inc.',
      years: [tinyNegatives, missingCapex],
    }

    const chartData = buildSecCashFlowChartData(response, 'billions')
    expect(chartData[0].operatingCashFlow).toBe(145.1)
    expect(chartData[0].capex).toBeNull()
    expect(chartData[0].freeCashFlow).toBeNull()
    expect(Object.is(chartData[1].capex, 0)).toBe(true)
    expect(Object.is(chartData[1].freeCashFlow, 0)).toBe(true)
  })

  it('caps to the five most recent fiscal years sorted ascending', () => {
    const years = [2025, 2021, 2026, 2020, 2023, 2024, 2022].map((year) =>
      makeCashFlowYear(year, `${year}-09-26`),
    )
    const response: SecAaplCashFlowStatementResponse = {
      ticker: 'AAPL',
      cik: '0000320193',
      companyName: 'Apple Inc.',
      years,
    }

    expect(
      buildSecCashFlowChartData(response, 'millions').map(
        (point) => point.fiscalYearLabel,
      ),
    ).toEqual(['FY2022', 'FY2023', 'FY2024', 'FY2025', 'FY2026'])
  })
})

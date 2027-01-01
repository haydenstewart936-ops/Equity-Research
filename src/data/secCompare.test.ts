import { describe, expect, it } from 'vitest'
import {
  buildSecCompareCsvFilename,
  buildSecCompareMarginChartData,
  buildSecCompareRevenueChartData,
  compareSnapshotsToCsv,
  extractLatestCompareMetrics,
  formatCompareTickersParam,
  parseCompareTickersParam,
} from './secCompare'
import type { SecMultiCompanyIncomeStatementResponse } from '../types/secMultiCompany'

function makeCompany(
  ticker: string,
  companyName: string,
  years: Array<{
    fiscalYear: number
    periodEnd: string
    revenue: number | null
    operatingIncome: number | null
    netIncome: number | null
  }>,
): SecMultiCompanyIncomeStatementResponse {
  const wrap = (val: number | null) => ({
    value: val,
    unit: val === null ? null : ('USD' as const),
    source: null,
  })
  return {
    ticker,
    cik: '0000000001',
    companyName,
    years: years.map((year) => ({
      fiscalYear: year.fiscalYear,
      periodEnd: year.periodEnd,
      revenue: wrap(year.revenue),
      operatingIncome: wrap(year.operatingIncome),
      netIncome: wrap(year.netIncome),
    })),
  }
}

describe('parseCompareTickersParam and formatCompareTickersParam', () => {
  it('normalizes, deduplicates, filters invalid values, and caps at 4 tickers', () => {
    expect(
      parseCompareTickersParam(' aapl, MSFT,aapl, bad!, brk.b, wmt, nvda '),
    ).toEqual(['AAPL', 'MSFT', 'BRK.B', 'WMT'])
    expect(parseCompareTickersParam(null)).toEqual([])
    expect(formatCompareTickersParam(['aapl', 'MSFT', 'AAPL', 'wmt'])).toBe(
      'AAPL,MSFT,WMT',
    )
  })
})

describe('extractLatestCompareMetrics', () => {
  it('computes hand-checked latest metrics and preserves mismatched fiscal year-ends', () => {
    const msft = makeCompany('MSFT', 'Microsoft Corporation', [
      {
        fiscalYear: 2024,
        periodEnd: '2024-06-30',
        revenue: 245_122_000_000,
        operatingIncome: 109_433_000_000,
        netIncome: 88_136_000_000,
      },
      {
        fiscalYear: 2025,
        periodEnd: '2025-06-30',
        revenue: 281_724_000_000,
        operatingIncome: 128_528_000_000,
        netIncome: 101_832_000_000,
      },
    ])

    const millions = extractLatestCompareMetrics(msft, 'millions')
    const billions = extractLatestCompareMetrics(msft, 'billions')

    expect(millions.fiscalYearLabel).toBe('FY2025')
    expect(millions.periodEndLabel).toBe('Jun 30, 2025')
    expect(millions.revenue.formattedValue).toBe('$281,724M')
    expect(billions.revenue.formattedValue).toBe('$281.72B')
    // YoY = (281,724 - 245,122) / 245,122 = 14.93% -> 14.9%
    expect(millions.yoyRevenueGrowth.formattedValue).toBe('14.9%')
    // Op margin = 128,528 / 281,724 = 45.62% -> 45.6%
    expect(millions.operatingMargin.formattedValue).toBe('45.6%')
    expect(millions.operatingMarginPercent).toBe(45.6)
    // Net margin = 101,832 / 281,724 = 36.15% -> 36.1%
    expect(millions.netProfitMargin.formattedValue).toBe('36.1%')
    expect(millions.netMarginPercent).toBe(36.1)
  })

  it('handles null inputs as Unavailable and <= 0 denominators as Not meaningful', () => {
    const missing = makeCompany('MISS', 'Missing Co', [
      {
        fiscalYear: 2025,
        periodEnd: '2025-12-31',
        revenue: 100_000_000_000,
        operatingIncome: null,
        netIncome: null,
      },
    ])
    const snapMissing = extractLatestCompareMetrics(missing, 'billions')
    expect(snapMissing.yoyRevenueGrowth.formattedValue).toBe('Unavailable')
    expect(snapMissing.operatingMargin.formattedValue).toBe('Unavailable')
    expect(snapMissing.netProfitMargin.formattedValue).toBe('Unavailable')
    expect(snapMissing.operatingMarginPercent).toBeNull()
    expect(snapMissing.netMarginPercent).toBeNull()

    const zeroRev = makeCompany('ZERO', 'Zero Co', [
      {
        fiscalYear: 2024,
        periodEnd: '2024-12-31',
        revenue: 0,
        operatingIncome: 0,
        netIncome: -5_000_000_000,
      },
      {
        fiscalYear: 2025,
        periodEnd: '2025-12-31',
        revenue: -10_000_000_000,
        operatingIncome: -2_000_000_000,
        netIncome: -5_000_000_000,
      },
    ])
    const snapZero = extractLatestCompareMetrics(zeroRev, 'billions')
    expect(snapZero.yoyRevenueGrowth.formattedValue).toBe('Not meaningful')
    expect(snapZero.operatingMargin.formattedValue).toBe('Not meaningful')
    expect(snapZero.netProfitMargin.formattedValue).toBe('Not meaningful')
    expect(snapZero.operatingMarginPercent).toBeNull()
    expect(snapZero.netMarginPercent).toBeNull()
  })

  it('keeps negative net margin numeric when revenue is positive and builds chart data', () => {
    const loss = makeCompany('LOSS', 'Loss Co', [
      {
        fiscalYear: 2025,
        periodEnd: '2025-01-31',
        revenue: 200_000_000_000,
        operatingIncome: 10_000_000_000,
        netIncome: -10_000_000_000,
      },
    ])
    const snap = extractLatestCompareMetrics(loss, 'billions')
    expect(snap.operatingMargin.formattedValue).toBe('5.0%')
    expect(snap.netProfitMargin.formattedValue).toBe('-5.0%')
    expect(buildSecCompareMarginChartData([snap])).toEqual([
      {
        ticker: 'LOSS',
        companyName: 'Loss Co',
        periodEndLabel: 'Jan 31, 2025',
        operatingMarginPercent: 5,
        netMarginPercent: -5,
      },
    ])
  })
})

describe('buildSecCompareRevenueChartData', () => {
  it('scales revenue by unit, preserves null, and normalizes -0 to 0', () => {
    const msft = extractLatestCompareMetrics(
      makeCompany('MSFT', 'Microsoft Corporation', [
        {
          fiscalYear: 2025,
          periodEnd: '2025-06-30',
          revenue: 281_724_000_000,
          operatingIncome: 128_528_000_000,
          netIncome: 101_832_000_000,
        },
      ]),
      'billions',
    )
    const missing = extractLatestCompareMetrics(
      makeCompany('MISS', 'Missing Co', [
        {
          fiscalYear: 2025,
          periodEnd: '2025-12-31',
          revenue: null,
          operatingIncome: null,
          netIncome: null,
        },
      ]),
      'billions',
    )
    const tinyNeg = extractLatestCompareMetrics(
      makeCompany('NEGZ', 'Tiny Neg Co', [
        {
          fiscalYear: 2025,
          periodEnd: '2025-12-31',
          revenue: -1_000,
          operatingIncome: null,
          netIncome: null,
        },
      ]),
      'billions',
    )

    expect(
      buildSecCompareRevenueChartData([msft, missing, tinyNeg], 'billions'),
    ).toEqual([
      {
        ticker: 'MSFT',
        companyName: 'Microsoft Corporation',
        fiscalYearLabel: 'MSFT · FY2025',
        periodEndLabel: 'Jun 30, 2025',
        revenue: 281.72,
      },
      {
        ticker: 'MISS',
        companyName: 'Missing Co',
        fiscalYearLabel: 'MISS · FY2025',
        periodEndLabel: 'Dec 31, 2025',
        revenue: null,
      },
      {
        ticker: 'NEGZ',
        companyName: 'Tiny Neg Co',
        fiscalYearLabel: 'NEGZ · FY2025',
        periodEndLabel: 'Dec 31, 2025',
        revenue: 0,
      },
    ])

    expect(
      buildSecCompareRevenueChartData([msft], 'millions')[0].revenue,
    ).toBe(281724)
    expect(Object.is(buildSecCompareRevenueChartData([tinyNeg], 'billions')[0].revenue, -0)).toBe(false)
  })
})

describe('compareSnapshotsToCsv and buildSecCompareCsvFilename', () => {
  it('sanitizes comparison CSV filenames and includes active unit', () => {
    expect(buildSecCompareCsvFilename(['aapl', 'MSFT', 'AAPL'], 'billions')).toBe(
      'compare-AAPL-MSFT-usd-billions.csv',
    )
    expect(buildSecCompareCsvFilename(['bad!', ''], 'millions')).toBe(
      'compare-sec-usd-millions.csv',
    )
  })

  it('serializes RFC-4180 CSV with formula escaping, blank nulls, unprefixed negatives, and exact period ends', () => {
    const special = extractLatestCompareMetrics(
      makeCompany('SPEC', '=SUM(1,1), "Alpha" Corp', [
        {
          fiscalYear: 2024,
          periodEnd: '2024-06-30',
          revenue: 100_000_000_000,
          operatingIncome: 20_000_000_000,
          netIncome: 15_000_000_000,
        },
        {
          fiscalYear: 2025,
          periodEnd: '2025-06-30',
          revenue: 120_000_000_000,
          operatingIncome: -5_000_000_000,
          netIncome: null,
        },
      ]),
      'millions',
    )
    const zeroBase = extractLatestCompareMetrics(
      makeCompany('ZERO', '+Beta @Co', [
        {
          fiscalYear: 2024,
          periodEnd: '2024-01-31',
          revenue: 0,
          operatingIncome: 0,
          netIncome: 0,
        },
        {
          fiscalYear: 2025,
          periodEnd: '2025-01-31',
          revenue: -10_000_000_000,
          operatingIncome: -2_000_000_000,
          netIncome: -3_000_000_000,
        },
      ]),
      'millions',
    )

    const csvMillions = compareSnapshotsToCsv([special, zeroBase], 'millions')
    const rows = csvMillions.split('\r\n')
    expect(rows).toHaveLength(10)
    expect(rows[0]).toBe('Metric (USD millions),SPEC,ZERO')
    expect(rows[1]).toBe('Company,"\'=SUM(1,1), ""Alpha"" Corp",\'+Beta @Co')
    expect(rows[2]).toBe('Fiscal year,FY2025,FY2025')
    expect(rows[3]).toBe('Period end,2025-06-30,2025-01-31')
    expect(rows[4]).toBe('Revenue,120000,-10000')
    expect(rows[5]).toBe('Operating income,-5000,-2000')
    expect(rows[6]).toBe('Net income,,-3000')
    expect(rows[7]).toBe('YoY revenue growth,20.0%,Not meaningful')
    expect(rows[8]).toBe('Operating margin,-4.2%,Not meaningful')
    expect(rows[9]).toBe('Net profit margin,,Not meaningful')

    const csvBillions = compareSnapshotsToCsv([special, zeroBase], 'billions')
    const billionRows = csvBillions.split('\r\n')
    expect(billionRows[0]).toBe('Metric (USD billions),SPEC,ZERO')
    expect(billionRows[4]).toBe('Revenue,120,-10')
    expect(billionRows[5]).toBe('Operating income,-5,-2')
    expect(billionRows[6]).toBe('Net income,,-3')
  })
})

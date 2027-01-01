import { describe, expect, it } from 'vitest'
import {
  buildSecCompareMarginChartData,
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

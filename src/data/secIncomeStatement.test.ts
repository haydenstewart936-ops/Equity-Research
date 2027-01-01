import { describe, expect, it, vi } from 'vitest'
import {
  buildSecChartData,
  calculateSecMarginsAndGrowth,
  fetchAaplIncomeStatement,
  formatScaledSecUsd,
  formatSecDate,
  formatSecPercent,
  formatSecPeriodRange,
  formatSecUsd,
  mapSecIncomeStatement,
  parseRetryAfterHeader,
  safeSecFilingUrl,
  SecFetchError,
} from './secIncomeStatement'
import type { SecAaplIncomeStatementResponse } from '../types/sec'

function makeSampleResponse(
  overrides: Partial<SecAaplIncomeStatementResponse> = {},
): SecAaplIncomeStatementResponse {
  return {
    ticker: 'AAPL',
    cik: '0000320193',
    companyName: 'Apple Inc.',
    years: [
      {
        fiscalYear: 2024,
        periodEnd: '2024-09-28',
        revenue: {
          value: 391_035_000_000,
          unit: 'USD',
          source: {
            tag: 'RevenueFromContractWithCustomerExcludingAssessedTax',
            form: '10-K',
            accessionNumber: '0000320193-24-000123',
            filed: '2024-11-01',
            filingUrl:
              'https://www.sec.gov/Archives/edgar/data/320193/000032019324000123/0000320193-24-000123-index.html',
            period: { start: '2023-10-01', end: '2024-09-28' },
          },
        },
        operatingIncome: {
          value: 123_216_000_000,
          unit: 'USD',
          source: {
            tag: 'OperatingIncomeLoss',
            form: '10-K',
            accessionNumber: '0000320193-24-000123',
            filed: '2024-11-01',
            filingUrl:
              'https://www.sec.gov/Archives/edgar/data/320193/000032019324000123/0000320193-24-000123-index.html',
            period: { start: '2023-10-01', end: '2024-09-28' },
          },
        },
        netIncome: {
          value: null,
          unit: null,
          source: null,
        },
      },
      {
        fiscalYear: 2023,
        periodEnd: '2023-09-30',
        revenue: {
          value: 383_285_000_000,
          unit: 'USD',
          source: {
            tag: 'RevenueFromContractWithCustomerExcludingAssessedTax',
            form: '10-K',
            accessionNumber: '0000320193-23-000106',
            filed: '2023-11-03',
            filingUrl:
              'https://www.sec.gov/Archives/edgar/data/320193/000032019323000106/0000320193-23-000106-index.html',
            period: { start: '2022-09-25', end: '2023-09-30' },
          },
        },
        operatingIncome: {
          value: 114_301_000_000,
          unit: 'USD',
          source: {
            tag: 'OperatingIncomeLoss',
            form: '10-K/A',
            accessionNumber: '0000320193-23-000107',
            filed: '2023-11-10',
            filingUrl:
              'https://www.sec.gov/Archives/edgar/data/320193/000032019323000107/0000320193-23-000107-index.html',
            period: { start: '2022-09-25', end: '2023-09-30' },
          },
        },
        netIncome: {
          value: 96_995_000_000,
          unit: 'USD',
          source: {
            tag: 'NetIncomeLoss',
            form: '10-K',
            accessionNumber: '0000320193-23-000106',
            filed: '2023-11-03',
            filingUrl: 'https://evil.example/fake-filing',
            period: { start: '2022-09-25', end: '2023-09-30' },
          },
        },
      },
    ],
    ...overrides,
  }
}

describe('formatSecUsd', () => {
  it('formats positive values in billions and millions', () => {
    expect(formatSecUsd(391_035_000_000, 'billions')).toBe('$391.04B')
    expect(formatSecUsd(391_035_000_000, 'millions')).toBe('$391,035M')
    expect(formatSecUsd(500_000, 'millions')).toBe('$0.5M')
  })

  it('formats negative values in parentheses', () => {
    expect(formatSecUsd(-1_250_000_000, 'billions')).toBe('($1.25B)')
    expect(formatSecUsd(-1_250_000_000, 'millions')).toBe('($1,250M)')
  })

  it('formats actual zero as $0 rather than Unavailable', () => {
    expect(formatSecUsd(0, 'billions')).toBe('$0.00B')
    expect(formatSecUsd(0, 'millions')).toBe('$0M')
    expect(formatSecUsd(-1, 'billions')).toBe('$0.00B')
  })

  it('returns Unavailable (never $0) for null, undefined, or non-finite values', () => {
    expect(formatSecUsd(null, 'billions')).toBe('Unavailable')
    expect(formatSecUsd(null, 'millions')).toBe('Unavailable')
    expect(formatSecUsd(undefined, 'billions')).toBe('Unavailable')
    expect(formatSecUsd(Number.NaN, 'billions')).toBe('Unavailable')
    expect(formatSecUsd(Number.POSITIVE_INFINITY, 'billions')).toBe(
      'Unavailable',
    )
  })
})

describe('formatSecDate and formatSecPeriodRange', () => {
  it('formats ISO dates in UTC without timezone shifting', () => {
    expect(formatSecDate('2024-09-28')).toBe('Sep 28, 2024')
    expect(formatSecDate('2023-10-01')).toBe('Oct 1, 2023')
  })

  it('returns Unavailable for invalid or missing dates', () => {
    expect(formatSecDate(null)).toBe('Unavailable')
    expect(formatSecDate('not-a-date')).toBe('Unavailable')
    expect(formatSecDate('2024-02-31')).toBe('Unavailable')
  })

  it('formats complete and partial period ranges', () => {
    expect(formatSecPeriodRange('2023-10-01', '2024-09-28')).toBe(
      'Oct 1, 2023 – Sep 28, 2024',
    )
    expect(formatSecPeriodRange(null, '2024-09-28')).toBe('Ended Sep 28, 2024')
    expect(formatSecPeriodRange('2023-10-01', null)).toBe('Started Oct 1, 2023')
    expect(formatSecPeriodRange(null, null)).toBe('Unavailable')
  })
})

describe('safeSecFilingUrl', () => {
  it('allows https links to sec.gov hosts only', () => {
    expect(
      safeSecFilingUrl(
        'https://www.sec.gov/Archives/edgar/data/320193/000032019324000123/index.html',
      ),
    ).toBe(
      'https://www.sec.gov/Archives/edgar/data/320193/000032019324000123/index.html',
    )
    expect(safeSecFilingUrl('https://sec.gov/edgar/search/')).toBe(
      'https://sec.gov/edgar/search/',
    )
    expect(safeSecFilingUrl('http://www.sec.gov/Archives/index.html')).toBeNull()
    expect(safeSecFilingUrl('https://evil.example/fake')).toBeNull()
    expect(safeSecFilingUrl('javascript:alert(1)')).toBeNull()
    expect(safeSecFilingUrl(null)).toBeNull()
  })
})

describe('parseRetryAfterHeader', () => {
  it('parses numeric seconds and HTTP-date headers', () => {
    const nowMs = Date.parse('2026-12-31T20:00:00Z')
    expect(parseRetryAfterHeader('42', nowMs)).toBe(42)
    expect(parseRetryAfterHeader('2.1', nowMs)).toBe(3)
    expect(
      parseRetryAfterHeader('Thu, 31 Dec 2026 20:01:30 GMT', nowMs),
    ).toBe(90)
    expect(parseRetryAfterHeader(null, nowMs)).toBeNull()
    expect(parseRetryAfterHeader('invalid', nowMs)).toBeNull()
  })
})

describe('mapSecIncomeStatement', () => {
  it('sorts fiscal years ascending, formats null as Unavailable, and filters unsafe links', () => {
    const mapped = mapSecIncomeStatement(makeSampleResponse(), 'billions')

    expect(mapped.fiscalYears.map((fy) => fy.fiscalYearLabel)).toEqual([
      'FY2023',
      'FY2024',
    ])
    expect(mapped.fiscalYears[1].periodEndLabel).toBe('Sep 28, 2024')

    const revenueRow = mapped.rows.find((row) => row.id === 'revenue')
    const operatingRow = mapped.rows.find((row) => row.id === 'operatingIncome')
    const netIncomeRow = mapped.rows.find((row) => row.id === 'netIncome')

    expect(revenueRow?.cells.map((cell) => cell.formattedValue)).toEqual([
      '$383.29B',
      '$391.04B',
    ])
    expect(operatingRow?.cells.map((cell) => cell.formattedValue)).toEqual([
      '$114.30B',
      '$123.22B',
    ])
    expect(netIncomeRow?.cells.map((cell) => cell.formattedValue)).toEqual([
      '$97.00B',
      'Unavailable',
    ])

    // Unsafe URL on FY2023 net income is stripped to null
    expect(netIncomeRow?.cells[0].safeFilingUrl).toBeNull()
    // Missing FY2024 net income keeps null value and null URL
    expect(netIncomeRow?.cells[1].value).toBeNull()
    expect(netIncomeRow?.cells[1].safeFilingUrl).toBeNull()
  })

  it('groups source filings by fiscal year and accession number', () => {
    const mapped = mapSecIncomeStatement(makeSampleResponse(), 'millions')

    expect(mapped.filings).toHaveLength(3)
    expect(mapped.filings[0]).toMatchObject({
      fiscalYear: 2024,
      form: '10-K',
      periodLabel: 'Oct 1, 2023 – Sep 28, 2024',
      filedLabel: 'Nov 1, 2024',
      metrics: ['Revenue', 'Operating income'],
    })
    expect(mapped.filings[1]).toMatchObject({
      fiscalYear: 2023,
      form: '10-K/A',
      metrics: ['Operating income'],
    })
    expect(mapped.filings[2]).toMatchObject({
      fiscalYear: 2023,
      form: '10-K',
      metrics: ['Revenue'],
    })
  })

  it('keeps separate filing rows when same year and accession have differing period dates', () => {
    const sample = makeSampleResponse()
    const fy2024 = sample.years[0]
    fy2024.operatingIncome = {
      ...fy2024.operatingIncome,
      source: {
        ...fy2024.operatingIncome.source!,
        period: { start: '2023-09-30', end: '2024-09-28' },
      },
    }

    const mapped = mapSecIncomeStatement(sample, 'billions')
    const fy2024Filings = mapped.filings.filter(
      (filing) => filing.fiscalYear === 2024,
    )

    expect(fy2024Filings).toHaveLength(2)
    expect(fy2024Filings.map((filing) => filing.periodLabel)).toEqual([
      'Oct 1, 2023 – Sep 28, 2024',
      'Sep 30, 2023 – Sep 28, 2024',
    ])
    expect(fy2024Filings[0].metrics).toEqual(['Revenue'])
    expect(fy2024Filings[1].metrics).toEqual(['Operating income'])
  })

  it('caps displayed periods to the five most recent fiscal years', () => {
    const sample = makeSampleResponse()
    const baseYear = sample.years[0]
    const sevenYears = [2018, 2019, 2020, 2021, 2022, 2023, 2024].map((year) => ({
      ...baseYear,
      fiscalYear: year,
      periodEnd: `${year}-09-28`,
    }))

    const mapped = mapSecIncomeStatement(
      makeSampleResponse({ years: sevenYears }),
      'billions',
    )

    expect(mapped.fiscalYears.map((fy) => fy.fiscalYear)).toEqual([
      2020, 2021, 2022, 2023, 2024,
    ])
  })
})

describe('fetchAaplIncomeStatement', () => {
  it('returns the parsed response when the API succeeds', async () => {
    const payload = makeSampleResponse()
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json(payload),
    )

    await expect(fetchAaplIncomeStatement({ fetchImpl })).resolves.toEqual(
      payload,
    )
    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/aapl/income-statement',
      expect.objectContaining({
        headers: { Accept: 'application/json' },
      }),
    )
  })

  it('throws a rate-limit SecFetchError with Retry-After on HTTP 429', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json(
        { error: 'SEC rate limit reached. Try again later.' },
        { status: 429, headers: { 'Retry-After': '42' } },
      ),
    )

    await expect(
      fetchAaplIncomeStatement({ fetchImpl }),
    ).rejects.toMatchObject({
      name: 'SecFetchError',
      kind: 'rate-limit',
      status: 429,
      retryAfterSeconds: 42,
      message: 'SEC rate limit reached. Try again later.',
    })
  })

  it('throws an http SecFetchError on server errors', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json(
        { error: 'Unable to load Apple SEC income statement data.' },
        { status: 502 },
      ),
    )

    await expect(
      fetchAaplIncomeStatement({ fetchImpl }),
    ).rejects.toMatchObject({
      kind: 'http',
      status: 502,
      message: 'Unable to load Apple SEC income statement data.',
    })
  })

  it('throws a network SecFetchError when fetch rejects', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new TypeError('Failed to fetch'))

    await expect(
      fetchAaplIncomeStatement({ fetchImpl }),
    ).rejects.toBeInstanceOf(SecFetchError)
    await expect(
      fetchAaplIncomeStatement({ fetchImpl }),
    ).rejects.toMatchObject({ kind: 'network', status: null })
  })

  it('throws an invalid-response SecFetchError for non-JSON or wrong payloads', async () => {
    const htmlFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response('<html><body>Not JSON</body></html>', { status: 200 }),
    )
    await expect(
      fetchAaplIncomeStatement({ fetchImpl: htmlFetch }),
    ).rejects.toMatchObject({ kind: 'invalid-response', status: 200 })

    const wrongShapeFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ ticker: 'MSFT', years: [] }))
    await expect(
      fetchAaplIncomeStatement({ fetchImpl: wrongShapeFetch }),
    ).rejects.toMatchObject({ kind: 'invalid-response', status: 200 })
  })

  it('rejects malformed year rows inside the years array', async () => {
    const valid = makeSampleResponse()
    const baseYear = valid.years[0]

    const malformedPayloads: unknown[] = [
      { ...valid, years: [null] },
      { ...valid, years: [{ ...baseYear, fiscalYear: 2024.5 }] },
      { ...valid, years: [{ ...baseYear, periodEnd: '2024-02-31' }] },
      { ...valid, years: [{ ...baseYear, revenue: null }] },
      {
        ...valid,
        years: [{ ...baseYear, operatingIncome: { value: '123', unit: 'USD', source: null } }],
      },
      {
        ...valid,
        years: [{ ...baseYear, netIncome: { value: 100, unit: null, source: null } }],
      },
      {
        ...valid,
        years: [{ ...baseYear, revenue: { value: 100, unit: 'EUR', source: null } }],
      },
      {
        ...valid,
        years: [
          {
            ...baseYear,
            revenue: {
              value: 100,
              unit: 'USD',
              source: {
                ...baseYear.revenue.source!,
                form: '10-Q',
              },
            },
          },
        ],
      },
      {
        ...valid,
        years: [
          {
            ...baseYear,
            revenue: {
              value: 100,
              unit: 'USD',
              source: {
                ...baseYear.revenue.source!,
                period: { start: '', end: '2024-09-28' },
              },
            },
          },
        ],
      },
    ]

    for (const payload of malformedPayloads) {
      const fetchImpl = vi
        .fn<typeof fetch>()
        .mockResolvedValue(Response.json(payload))
      await expect(
        fetchAaplIncomeStatement({ fetchImpl }),
      ).rejects.toMatchObject({ kind: 'invalid-response', status: 200 })
    }
  })
})

describe('buildSecChartData', () => {
  it('scales values in billions and millions and preserves null (never 0)', () => {
    const sample = makeSampleResponse()

    const billions = buildSecChartData(sample, 'billions')
    expect(billions).toEqual([
      {
        fiscalYear: 2023,
        fiscalYearLabel: 'FY2023',
        periodEndLabel: 'Sep 30, 2023',
        revenue: 383.29,
        operatingIncome: 114.3,
        netIncome: 97,
      },
      {
        fiscalYear: 2024,
        fiscalYearLabel: 'FY2024',
        periodEndLabel: 'Sep 28, 2024',
        revenue: 391.04,
        operatingIncome: 123.22,
        netIncome: null,
      },
    ])

    const millions = buildSecChartData(sample, 'millions')
    expect(millions[0].revenue).toBe(383285)
    expect(millions[1].operatingIncome).toBe(123216)
    expect(millions[1].netIncome).toBeNull()
  })

  it('keeps actual zero as 0, avoids -0, and preserves negative values', () => {
    const sample = makeSampleResponse()
    sample.years[0] = {
      ...sample.years[0],
      revenue: { value: 0, unit: 'USD', source: null },
      operatingIncome: { value: -1, unit: 'USD', source: null },
      netIncome: { value: -2_500_000_000, unit: 'USD', source: null },
    }

    const billions = buildSecChartData(sample, 'billions')
    expect(billions[1].revenue).toBe(0)
    expect(Object.is(billions[1].operatingIncome, 0)).toBe(true)
    expect(billions[1].netIncome).toBe(-2.5)
  })

  it('caps chart data to the five most recent fiscal years sorted ascending', () => {
    const sample = makeSampleResponse()
    const baseYear = sample.years[0]
    const sevenYears = [2024, 2019, 2022, 2018, 2023, 2020, 2021].map((year) => ({
      ...baseYear,
      fiscalYear: year,
      periodEnd: `${year}-09-28`,
    }))

    const chartData = buildSecChartData(
      makeSampleResponse({ years: sevenYears }),
      'billions',
    )

    expect(chartData.map((point) => point.fiscalYearLabel)).toEqual([
      'FY2020',
      'FY2021',
      'FY2022',
      'FY2023',
      'FY2024',
    ])
  })
})

describe('formatScaledSecUsd and formatSecPercent', () => {
  it('formats already-scaled USD values for the chart and table', () => {
    expect(formatScaledSecUsd(391.04, 'billions')).toBe('$391.04B')
    expect(formatScaledSecUsd(-2.5, 'billions')).toBe('($2.50B)')
    expect(formatScaledSecUsd(391035, 'millions')).toBe('$391,035M')
    expect(formatScaledSecUsd(0, 'billions')).toBe('$0.00B')
    expect(formatScaledSecUsd(-0.001, 'billions')).toBe('$0.00B')
    expect(formatScaledSecUsd(null, 'billions')).toBe('Unavailable')
    expect(formatScaledSecUsd(Number.NaN, 'millions')).toBe('Unavailable')
  })

  it('formats ratios as plain percentages and avoids -0.0%', () => {
    expect(formatSecPercent(0.33)).toBe('33.0%')
    expect(formatSecPercent(-0.05)).toBe('-5.0%')
    expect(formatSecPercent(0)).toBe('0.0%')
    expect(formatSecPercent(-0.0001)).toBe('0.0%')
    expect(formatSecPercent(null)).toBe('Unavailable')
    expect(formatSecPercent(Number.POSITIVE_INFINITY)).toBe('Unavailable')
  })
})

describe('calculateSecMarginsAndGrowth', () => {
  it('computes normal YoY growth and margins and marks first-year YoY Unavailable', () => {
    // Hand-checked from makeSampleResponse():
    // FY2023 revenue = 383.285B, operatingIncome = 114.301B (29.8%), netIncome = 96.995B (25.3%)
    // FY2024 revenue = 391.035B (+2.0% YoY), operatingIncome = 123.216B (31.5%), netIncome = null
    const rows = calculateSecMarginsAndGrowth(makeSampleResponse())

    const yoy = rows.find((row) => row.id === 'yoyRevenueGrowth')
    const operating = rows.find((row) => row.id === 'operatingMargin')
    const net = rows.find((row) => row.id === 'netProfitMargin')

    expect(yoy?.cells.map((cell) => cell.formattedValue)).toEqual([
      'Unavailable',
      '2.0%',
    ])
    expect(operating?.cells.map((cell) => cell.formattedValue)).toEqual([
      '29.8%',
      '31.5%',
    ])
    expect(net?.cells.map((cell) => cell.formattedValue)).toEqual([
      '25.3%',
      'Unavailable',
    ])
    expect(yoy?.cells[0].value).toBeNull()
    expect(yoy?.cells[1].value).toBeCloseTo(
      (391_035_000_000 - 383_285_000_000) / 383_285_000_000,
      6,
    )
  })

  it('returns Unavailable for null inputs and never coerces null to 0', () => {
    const sample = makeSampleResponse()
    sample.years[1].revenue = { value: null, unit: null, source: null }
    sample.years[0].operatingIncome = { value: null, unit: null, source: null }

    const rows = calculateSecMarginsAndGrowth(sample)
    const yoy = rows.find((row) => row.id === 'yoyRevenueGrowth')
    const operating = rows.find((row) => row.id === 'operatingMargin')
    const net = rows.find((row) => row.id === 'netProfitMargin')

    expect(yoy?.cells.map((cell) => cell.formattedValue)).toEqual([
      'Unavailable',
      'Unavailable',
    ])
    expect(operating?.cells.map((cell) => cell.formattedValue)).toEqual([
      'Unavailable',
      'Unavailable',
    ])
    expect(net?.cells.map((cell) => cell.formattedValue)).toEqual([
      'Unavailable',
      'Unavailable',
    ])
  })

  it('returns Not meaningful when denominator is zero or negative', () => {
    const sample = makeSampleResponse()
    // FY2023 has revenue = 0; FY2024 has revenue = -100B
    sample.years[1] = {
      ...sample.years[1],
      revenue: { value: 0, unit: 'USD', source: null },
      operatingIncome: { value: 10_000_000_000, unit: 'USD', source: null },
      netIncome: { value: 5_000_000_000, unit: 'USD', source: null },
    }
    sample.years[0] = {
      ...sample.years[0],
      revenue: { value: -100_000_000_000, unit: 'USD', source: null },
      operatingIncome: { value: -20_000_000_000, unit: 'USD', source: null },
      netIncome: { value: -30_000_000_000, unit: 'USD', source: null },
    }

    const rows = calculateSecMarginsAndGrowth(sample)
    const yoy = rows.find((row) => row.id === 'yoyRevenueGrowth')
    const operating = rows.find((row) => row.id === 'operatingMargin')
    const net = rows.find((row) => row.id === 'netProfitMargin')

    expect(yoy?.cells.map((cell) => cell.formattedValue)).toEqual([
      'Unavailable',
      'Not meaningful',
    ])
    expect(operating?.cells.map((cell) => cell.formattedValue)).toEqual([
      'Not meaningful',
      'Not meaningful',
    ])
    expect(net?.cells.map((cell) => cell.formattedValue)).toEqual([
      'Not meaningful',
      'Not meaningful',
    ])
  })

  it('handles negative net income with positive revenue and negative prior revenue', () => {
    const sample = makeSampleResponse()
    // FY2023 negative revenue makes FY2024 YoY growth Not meaningful
    sample.years[1] = {
      ...sample.years[1],
      revenue: { value: -50_000_000_000, unit: 'USD', source: null },
      operatingIncome: { value: -10_000_000_000, unit: 'USD', source: null },
      netIncome: { value: -15_000_000_000, unit: 'USD', source: null },
    }
    // FY2024 positive revenue with negative net income gives -5.0% net margin
    sample.years[0] = {
      ...sample.years[0],
      revenue: { value: 200_000_000_000, unit: 'USD', source: null },
      operatingIncome: { value: 20_000_000_000, unit: 'USD', source: null },
      netIncome: { value: -10_000_000_000, unit: 'USD', source: null },
    }

    const rows = calculateSecMarginsAndGrowth(sample)
    const yoy = rows.find((row) => row.id === 'yoyRevenueGrowth')
    const operating = rows.find((row) => row.id === 'operatingMargin')
    const net = rows.find((row) => row.id === 'netProfitMargin')

    expect(yoy?.cells[1].formattedValue).toBe('Not meaningful')
    expect(operating?.cells[1].formattedValue).toBe('10.0%')
    expect(net?.cells[1].formattedValue).toBe('-5.0%')
    expect(net?.cells[1].value).toBeCloseTo(-0.05, 6)
  })
})

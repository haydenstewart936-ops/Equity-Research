import { describe, expect, it, vi } from 'vitest'
import { SecFetchError } from './secIncomeStatement'
import {
  calculateSecBalanceSheetSnapshot,
  calculateSecCashFlowSnapshot,
  fetchAaplBalanceSheet,
  fetchAaplCashFlow,
  isValidBalanceSheetResponse,
  isValidCashFlowResponse,
  mapSecBalanceSheet,
  mapSecCashFlowStatement,
} from './secStatements'
import type {
  SecAaplBalanceSheetResponse,
  SecAaplCashFlowStatementResponse,
  SecAnnualBalanceSheet,
  SecAnnualCashFlowStatement,
  SecBalanceSheetValue,
  SecCashFlowStatementValue,
} from '../types/sec'

function bsVal(
  value: number | null,
  periodEnd: string,
  options: {
    tag?: string
    form?: '10-K' | '10-K/A'
    accessionNumber?: string
    filed?: string
    filingUrl?: string
  } = {},
): SecBalanceSheetValue {
  if (value === null) return { value: null, unit: null, source: null }
  const accn = options.accessionNumber ?? '0000320193-26-000026'
  return {
    value,
    unit: 'USD',
    source: {
      tag: options.tag ?? 'Assets',
      form: options.form ?? '10-K',
      accessionNumber: accn,
      filed: options.filed ?? '2026-11-03',
      filingUrl:
        options.filingUrl ??
        `https://www.sec.gov/Archives/edgar/data/320193/${accn.replaceAll('-', '')}/${accn}-index.html`,
      periodEnd,
    },
  }
}

function cfVal(
  value: number | null,
  start: string,
  end: string,
  options: {
    tag?: string
    form?: '10-K' | '10-K/A'
    accessionNumber?: string
    filed?: string
    filingUrl?: string
  } = {},
): SecCashFlowStatementValue {
  if (value === null) return { value: null, unit: null, source: null }
  const accn = options.accessionNumber ?? '0000320193-26-000026'
  return {
    value,
    unit: 'USD',
    source: {
      tag: options.tag ?? 'NetIncomeLoss',
      form: options.form ?? '10-K',
      accessionNumber: accn,
      filed: options.filed ?? '2026-11-03',
      filingUrl:
        options.filingUrl ??
        `https://www.sec.gov/Archives/edgar/data/320193/${accn.replaceAll('-', '')}/${accn}-index.html`,
      period: { start, end },
    },
  }
}

function makeBalanceSheetYear(
  fiscalYear: number,
  periodEnd: string,
): SecAnnualBalanceSheet {
  return {
    fiscalYear,
    periodEnd,
    cashAndCashEquivalents: bsVal(36_305_000_000, periodEnd),
    currentMarketableSecurities: bsVal(20_417_000_000, periodEnd),
    accountsReceivable: bsVal(43_817_000_000, periodEnd),
    vendorNontradeReceivables: bsVal(39_896_000_000, periodEnd),
    inventory: bsVal(14_541_000_000, periodEnd),
    otherCurrentAssets: bsVal(18_881_000_000, periodEnd),
    totalCurrentAssets: bsVal(173_857_000_000, periodEnd),
    noncurrentMarketableSecurities: bsVal(80_000_000_000, periodEnd),
    propertyPlantAndEquipment: bsVal(50_000_000_000, periodEnd),
    noncurrentIntangibleAssets: bsVal(
      fiscalYear === 2026 ? 20_278_000_000 : 11_093_000_000,
      periodEnd,
    ),
    otherNoncurrentAssets: bsVal(null, periodEnd),
    totalNoncurrentAssets: bsVal(230_691_000_000, periodEnd),
    totalAssets: bsVal(404_548_000_000, periodEnd),
    accountsPayable: bsVal(60_000_000_000, periodEnd),
    otherCurrentLiabilities: bsVal(40_000_000_000, periodEnd),
    deferredRevenue: bsVal(8_000_000_000, periodEnd),
    commercialPaper: bsVal(0, periodEnd),
    currentTermDebt: bsVal(10_000_000_000, periodEnd),
    totalCurrentLiabilities: bsVal(118_000_000_000, periodEnd),
    noncurrentTermDebt: bsVal(85_000_000_000, periodEnd),
    otherNoncurrentLiabilities: bsVal(89_455_000_000, periodEnd),
    totalNoncurrentLiabilities: bsVal(174_455_000_000, periodEnd),
    totalLiabilities: bsVal(292_455_000_000, periodEnd),
    commonStockAndAdditionalPaidInCapital: bsVal(85_000_000_000, periodEnd),
    retainedEarnings: bsVal(30_000_000_000, periodEnd),
    accumulatedOtherComprehensiveIncomeLoss: bsVal(-2_907_000_000, periodEnd),
    totalShareholdersEquity: bsVal(112_093_000_000, periodEnd),
    totalLiabilitiesAndStockholdersEquity: bsVal(404_548_000_000, periodEnd),
  }
}

function makeBalanceSheetResponse(
  overrides: Partial<SecAaplBalanceSheetResponse> = {},
): SecAaplBalanceSheetResponse {
  return {
    ticker: 'AAPL',
    cik: '0000320193',
    companyName: 'Apple Inc.',
    years: [
      makeBalanceSheetYear(2026, '2026-09-26'),
      makeBalanceSheetYear(2025, '2025-09-27'),
    ],
    ...overrides,
  }
}

function makeCashFlowYear(
  fiscalYear: number,
  start: string,
  end: string,
): SecAnnualCashFlowStatement {
  return {
    fiscalYear,
    periodEnd: end,
    netIncome: cfVal(132_175_000_000, start, end),
    depreciationAndAmortization: cfVal(12_000_000_000, start, end),
    shareBasedCompensation: cfVal(11_000_000_000, start, end),
    otherNoncashAdjustments: cfVal(-2_000_000_000, start, end),
    accountsReceivableChange: cfVal(-3_994_000_000, start, end),
    vendorNontradeReceivablesChange: cfVal(-1_000_000_000, start, end),
    inventoryChange: cfVal(-500_000_000, start, end),
    otherOperatingAssetsChange: cfVal(null, start, end),
    accountsPayableChange: cfVal(1_500_000_000, start, end),
    otherOperatingLiabilitiesChange: cfVal(-4_084_000_000, start, end),
    netCashFromOperatingActivities: cfVal(145_097_000_000, start, end),
    marketableSecuritiesPurchases: cfVal(-54_945_000_000, start, end),
    marketableSecuritiesMaturities: cfVal(30_000_000_000, start, end),
    marketableSecuritiesSales: cfVal(18_000_000_000, start, end),
    propertyPlantAndEquipmentPurchases: cfVal(-10_000_000_000, start, end),
    otherInvestingActivities: cfVal(-335_000_000, start, end),
    netCashFromInvestingActivities: cfVal(-17_280_000_000, start, end),
    taxWithholdingPaymentsForEquityAwards: cfVal(-6_793_000_000, start, end),
    dividendsPaid: cfVal(-15_721_000_000, start, end),
    shareRepurchases: cfVal(-90_000_000_000, start, end),
    proceedsFromLongTermDebt: cfVal(0, start, end),
    repaymentsOfLongTermDebt: cfVal(-10_000_000_000, start, end),
    shortTermDebtNetChangeMoreThanThreeMonths: cfVal(0, start, end),
    shortTermDebtNetChangeThreeMonthsOrLess: cfVal(-3_000_000_000, start, end),
    otherFinancingActivities: cfVal(-1_932_000_000, start, end),
    netCashFromFinancingActivities: cfVal(-127_446_000_000, start, end),
    netChangeInCash: cfVal(371_000_000, start, end),
  }
}

function makeCashFlowResponse(
  overrides: Partial<SecAaplCashFlowStatementResponse> = {},
): SecAaplCashFlowStatementResponse {
  return {
    ticker: 'AAPL',
    cik: '0000320193',
    companyName: 'Apple Inc.',
    years: [
      makeCashFlowYear(2026, '2025-09-28', '2026-09-26'),
      makeCashFlowYear(2025, '2024-09-29', '2025-09-27'),
    ],
    ...overrides,
  }
}

describe('Balance Sheet and Cash Flow validation', () => {
  it('accepts valid payloads including unknown extra fields on year objects', () => {
    const bs = makeBalanceSheetResponse()
    const bsWithExtra = {
      ...bs,
      years: [
        {
          ...bs.years[0],
          futureNoncurrentAssetLine: bsVal(20_278_000_000, '2026-09-26'),
        },
        bs.years[1],
      ],
    }

    const cf = makeCashFlowResponse()
    const cfWithExtra = {
      ...cf,
      years: [
        {
          ...cf.years[0],
          futureCashFlowField: { value: null, unit: null, source: null },
        },
        cf.years[1],
      ],
    }

    expect(isValidBalanceSheetResponse(bsWithExtra)).toBe(true)
    expect(isValidCashFlowResponse(cfWithExtra)).toBe(true)
  })

  it('rejects malformed balance sheet and cash flow year rows', () => {
    const bs = makeBalanceSheetResponse()
    const cf = makeCashFlowResponse()

    expect(
      isValidBalanceSheetResponse({
        ...bs,
        years: [{ ...bs.years[0], totalAssets: { value: 100, unit: null, source: null } }],
      }),
    ).toBe(false)
    expect(
      isValidBalanceSheetResponse({
        ...bs,
        years: [{ ...bs.years[0], periodEnd: '2026-02-31' }],
      }),
    ).toBe(false)
    expect(
      isValidBalanceSheetResponse({
        ...bs,
        years: [{ ...bs.years[0], inventory: undefined }],
      }),
    ).toBe(false)
    expect(
      isValidBalanceSheetResponse({
        ...bs,
        years: [{ ...bs.years[0], noncurrentIntangibleAssets: undefined }],
      }),
    ).toBe(false)
    expect(
      isValidCashFlowResponse({
        ...cf,
        years: [
          {
            ...cf.years[0],
            netIncome: { value: '123', unit: 'USD', source: null },
          },
        ],
      }),
    ).toBe(false)
    expect(
      isValidCashFlowResponse({
        ...cf,
        years: [
          {
            ...cf.years[0],
            taxWithholdingPaymentsForEquityAwards: cfVal(
              -6_793_000_000,
              '',
              '2026-09-26',
            ),
          },
        ],
      }),
    ).toBe(false)
    expect(
      isValidCashFlowResponse({
        ...cf,
        years: [
          {
            ...cf.years[0],
            dividendsPaid: cfVal(-15_721_000_000, '2025-09-28', '2026-09-26', {
              form: '10-Q' as '10-K',
            }),
          },
        ],
      }),
    ).toBe(false)
  })
})

describe('mapSecBalanceSheet', () => {
  it('sorts ascending, shows Unavailable for null, $0 for zero, and parentheses for negatives', () => {
    const mapped = mapSecBalanceSheet(makeBalanceSheetResponse(), 'billions')

    expect(mapped.fiscalYears.map((fy) => fy.fiscalYearLabel)).toEqual([
      'FY2025',
      'FY2026',
    ])

    const noncurrentRows = mapped.sections.find(
      (section) => section.id === 'noncurrent-assets',
    )?.rows
    const otherNoncurrent = noncurrentRows?.find(
      (row) => row.id === 'otherNoncurrentAssets',
    )
    expect(otherNoncurrent?.cells[1].formattedValue).toBe('Unavailable')
    expect(otherNoncurrent?.cells[1].value).toBeNull()
    const intangibleAssets = noncurrentRows?.find(
      (row) => row.id === 'noncurrentIntangibleAssets',
    )
    expect(intangibleAssets?.cells[1].value).toBe(20_278_000_000)

    const currentLiabRows = mapped.sections.find(
      (section) => section.id === 'current-liabilities',
    )?.rows
    const commercialPaper = currentLiabRows?.find(
      (row) => row.id === 'commercialPaper',
    )
    expect(commercialPaper?.cells[1].formattedValue).toBe('$0.00B')

    const equityRows = mapped.sections.find(
      (section) => section.id === 'equity',
    )?.rows
    const aoci = equityRows?.find(
      (row) => row.id === 'accumulatedOtherComprehensiveIncomeLoss',
    )
    expect(aoci?.cells[1].formattedValue).toBe('($2.91B)')

    const mappedMillions = mapSecBalanceSheet(
      makeBalanceSheetResponse(),
      'millions',
    )
    const totalAssetsRow = mappedMillions.sections
      .find((section) => section.id === 'total-assets')
      ?.rows.find((row) => row.id === 'totalAssets')
    expect(totalAssetsRow?.cells[1].formattedValue).toBe('$404,548M')
  })

  it('caps to 5 fiscal years and strips unsafe filing URLs', () => {
    const years = [2020, 2021, 2022, 2023, 2024, 2025, 2026].map((year) =>
      makeBalanceSheetYear(year, `${year}-09-26`),
    )
    years[6].totalAssets = bsVal(404_548_000_000, '2026-09-26', {
      filingUrl: 'https://evil.example/fake',
    })

    const mapped = mapSecBalanceSheet(
      makeBalanceSheetResponse({ years }),
      'billions',
    )

    expect(mapped.fiscalYears.map((fy) => fy.fiscalYear)).toEqual([
      2022, 2023, 2024, 2025, 2026,
    ])
    const totalAssets = mapped.sections
      .find((section) => section.id === 'total-assets')
      ?.rows.find((row) => row.id === 'totalAssets')
    expect(totalAssets?.cells[4].safeFilingUrl).toBeNull()
  })
})

describe('mapSecCashFlowStatement', () => {
  it('formats negative outflows in parentheses, null as Unavailable, and zero as $0', () => {
    const mappedBillions = mapSecCashFlowStatement(
      makeCashFlowResponse(),
      'billions',
    )
    const mappedMillions = mapSecCashFlowStatement(
      makeCashFlowResponse(),
      'millions',
    )

    const operatingRows = mappedBillions.sections.find(
      (section) => section.id === 'operating-activities',
    )?.rows
    expect(
      operatingRows?.find((row) => row.id === 'otherOperatingAssetsChange')
        ?.cells[1].formattedValue,
    ).toBe('Unavailable')

    const financingBillions = mappedBillions.sections.find(
      (section) => section.id === 'financing-activities',
    )?.rows
    const financingMillions = mappedMillions.sections.find(
      (section) => section.id === 'financing-activities',
    )?.rows

    expect(
      financingBillions?.find(
        (row) => row.id === 'taxWithholdingPaymentsForEquityAwards',
      )?.cells[1].formattedValue,
    ).toBe('($6.79B)')
    expect(
      financingMillions?.find(
        (row) => row.id === 'taxWithholdingPaymentsForEquityAwards',
      )?.cells[1].formattedValue,
    ).toBe('($6,793M)')
    expect(
      financingMillions?.find((row) => row.id === 'proceedsFromLongTermDebt')
        ?.cells[1].formattedValue,
    ).toBe('$0M')
    expect(
      financingBillions?.find(
        (row) => row.id === 'netCashFromFinancingActivities',
      )?.cells[1].formattedValue,
    ).toBe('($127.45B)')
  })

  it('keeps separate filing rows when same year and accession have different periods', () => {
    const response = makeCashFlowResponse()
    response.years[0].dividendsPaid = cfVal(
      -15_721_000_000,
      '2025-09-29',
      '2026-09-26',
    )

    const mapped = mapSecCashFlowStatement(response, 'billions')
    const fy2026Filings = mapped.filings.filter(
      (filing) => filing.fiscalYear === 2026,
    )

    expect(fy2026Filings).toHaveLength(2)
    expect(fy2026Filings.map((f) => f.periodLabel)).toEqual([
      'Sep 28, 2025 – Sep 26, 2026',
      'Sep 29, 2025 – Sep 26, 2026',
    ])
  })
})

describe('fetchAaplBalanceSheet and fetchAaplCashFlow', () => {
  it('fetches both endpoints and returns parsed responses', async () => {
    const bs = makeBalanceSheetResponse()
    const cf = makeCashFlowResponse()
    const bsFetch = vi.fn<typeof fetch>().mockResolvedValue(Response.json(bs))
    const cfFetch = vi.fn<typeof fetch>().mockResolvedValue(Response.json(cf))

    await expect(fetchAaplBalanceSheet({ fetchImpl: bsFetch })).resolves.toEqual(
      bs,
    )
    await expect(fetchAaplCashFlow({ fetchImpl: cfFetch })).resolves.toEqual(cf)
    expect(bsFetch).toHaveBeenCalledWith(
      '/api/aapl/balance-sheet',
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    )
    expect(cfFetch).toHaveBeenCalledWith(
      '/api/aapl/cash-flow',
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    )
  })

  it('handles 429 rate-limit, HTTP errors, network failures, and invalid JSON', async () => {
    const rateLimitFetch = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json(
        { error: 'SEC rate limit reached. Try again later.' },
        { status: 429, headers: { 'Retry-After': '15' } },
      ),
    )
    await expect(
      fetchAaplBalanceSheet({ fetchImpl: rateLimitFetch }),
    ).rejects.toMatchObject({
      kind: 'rate-limit',
      status: 429,
      retryAfterSeconds: 15,
    })

    const serverErrorFetch = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json(
        { error: 'Unable to load Apple SEC cash flow statement data.' },
        { status: 502 },
      ),
    )
    await expect(
      fetchAaplCashFlow({ fetchImpl: serverErrorFetch }),
    ).rejects.toMatchObject({
      kind: 'http',
      status: 502,
      message: 'Unable to load Apple SEC cash flow statement data.',
    })

    const networkFetch = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(
      fetchAaplBalanceSheet({ fetchImpl: networkFetch }),
    ).rejects.toBeInstanceOf(SecFetchError)
    await expect(
      fetchAaplBalanceSheet({ fetchImpl: networkFetch }),
    ).rejects.toMatchObject({ kind: 'network' })

    const htmlFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('<html>oops</html>', { status: 200 }))
    await expect(
      fetchAaplCashFlow({ fetchImpl: htmlFetch }),
    ).rejects.toMatchObject({ kind: 'invalid-response', status: 200 })
  })
})

describe('calculateSecBalanceSheetSnapshot', () => {
  it('computes hand-checked Apple FY2026 Current Ratio, Total Debt, and Net Cash', () => {
    const response = makeBalanceSheetResponse()
    const fy2026 = response.years[0]
    fy2026.totalCurrentAssets = bsVal(173_857_000_000, '2026-09-26')
    fy2026.totalCurrentLiabilities = bsVal(169_915_000_000, '2026-09-26')
    fy2026.commercialPaper = bsVal(1_997_000_000, '2026-09-26')
    fy2026.currentTermDebt = bsVal(9_906_000_000, '2026-09-26')
    fy2026.noncurrentTermDebt = bsVal(68_208_000_000, '2026-09-26')
    fy2026.cashAndCashEquivalents = bsVal(36_305_000_000, '2026-09-26')
    fy2026.currentMarketableSecurities = bsVal(20_417_000_000, '2026-09-26')
    fy2026.noncurrentMarketableSecurities = bsVal(80_213_000_000, '2026-09-26')

    const snapshotMillions = calculateSecBalanceSheetSnapshot(response, 'millions')
    const snapshotBillions = calculateSecBalanceSheetSnapshot(response, 'billions')

    const ratio = snapshotMillions.rows.find((row) => row.id === 'currentRatio')
    const debtM = snapshotMillions.rows.find((row) => row.id === 'totalDebt')
    const netCashM = snapshotMillions.rows.find((row) => row.id === 'netCashOrDebt')
    const debtB = snapshotBillions.rows.find((row) => row.id === 'totalDebt')
    const netCashB = snapshotBillions.rows.find((row) => row.id === 'netCashOrDebt')

    // FY2026 is index 1 because years are sorted ascending
    expect(ratio?.cells[1].formattedValue).toBe('1.02x')
    expect(ratio?.cells[1].value).toBeCloseTo(173_857 / 169_915, 6)
    expect(debtM?.cells[1].value).toBe(80_111_000_000)
    expect(debtM?.cells[1].formattedValue).toBe('$80,111M')
    expect(debtB?.cells[1].formattedValue).toBe('$80.11B')
    expect(netCashM?.cells[1].value).toBe(56_824_000_000)
    expect(netCashM?.cells[1].formattedValue).toBe('$56,824M')
    expect(netCashB?.cells[1].formattedValue).toBe('$56.82B')
    expect(mapSecBalanceSheet(response, 'millions').snapshot).toEqual(
      snapshotMillions,
    )
  })

  it('formats net debt in parentheses when total debt exceeds cash and securities', () => {
    const response = makeBalanceSheetResponse()
    const fy2026 = response.years[0]
    fy2026.cashAndCashEquivalents = bsVal(10_000_000_000, '2026-09-26')
    fy2026.currentMarketableSecurities = bsVal(5_000_000_000, '2026-09-26')
    fy2026.noncurrentMarketableSecurities = bsVal(5_000_000_000, '2026-09-26')
    fy2026.commercialPaper = bsVal(0, '2026-09-26')
    fy2026.currentTermDebt = bsVal(10_000_000_000, '2026-09-26')
    fy2026.noncurrentTermDebt = bsVal(25_000_000_000, '2026-09-26')

    const snapshot = calculateSecBalanceSheetSnapshot(response, 'billions')
    const netCash = snapshot.rows.find((row) => row.id === 'netCashOrDebt')
    expect(netCash?.cells[1].value).toBe(-15_000_000_000)
    expect(netCash?.cells[1].formattedValue).toBe('($15.00B)')
  })

  it('returns Unavailable for null inputs and Not meaningful for zero or negative Current Liabilities', () => {
    const response = makeBalanceSheetResponse()
    // FY2025: zero current liabilities and null commercial paper
    response.years[1].totalCurrentLiabilities = bsVal(0, '2025-09-27')
    response.years[1].commercialPaper = bsVal(null, '2025-09-27')
    // FY2026: negative current liabilities and null marketable securities
    response.years[0].totalCurrentLiabilities = bsVal(-5_000_000_000, '2026-09-26')
    response.years[0].noncurrentMarketableSecurities = bsVal(null, '2026-09-26')

    const snapshot = calculateSecBalanceSheetSnapshot(response, 'millions')
    const ratio = snapshot.rows.find((row) => row.id === 'currentRatio')
    const debt = snapshot.rows.find((row) => row.id === 'totalDebt')
    const netCash = snapshot.rows.find((row) => row.id === 'netCashOrDebt')

    expect(ratio?.cells.map((cell) => cell.formattedValue)).toEqual([
      'Not meaningful',
      'Not meaningful',
    ])
    expect(debt?.cells[0].formattedValue).toBe('Unavailable')
    expect(netCash?.cells.map((cell) => cell.formattedValue)).toEqual([
      'Unavailable',
      'Unavailable',
    ])
  })

  it('returns Unavailable for Current Ratio when either input is null', () => {
    const response = makeBalanceSheetResponse()
    response.years[1].totalCurrentAssets = bsVal(null, '2025-09-27')
    response.years[0].totalCurrentLiabilities = bsVal(null, '2026-09-26')

    const snapshot = calculateSecBalanceSheetSnapshot(response, 'billions')
    const ratio = snapshot.rows.find((row) => row.id === 'currentRatio')

    expect(ratio?.cells.map((cell) => cell.formattedValue)).toEqual([
      'Unavailable',
      'Unavailable',
    ])
  })
})

describe('calculateSecCashFlowSnapshot', () => {
  it('computes hand-checked Apple FY2026 Free Cash Flow without double-negating CapEx', () => {
    const response = makeCashFlowResponse()
    response.years[0].netCashFromOperatingActivities = cfVal(
      145_097_000_000,
      '2025-09-28',
      '2026-09-26',
    )
    response.years[0].propertyPlantAndEquipmentPurchases = cfVal(
      -9_041_000_000,
      '2025-09-28',
      '2026-09-26',
    )

    const snapshotM = calculateSecCashFlowSnapshot(response, 'millions')
    const snapshotB = calculateSecCashFlowSnapshot(response, 'billions')
    const fcfM = snapshotM.rows.find((row) => row.id === 'freeCashFlow')
    const fcfB = snapshotB.rows.find((row) => row.id === 'freeCashFlow')

    // $145,097M + (-$9,041M) = $136,056M
    expect(fcfM?.cells[1].value).toBe(136_056_000_000)
    expect(fcfM?.cells[1].formattedValue).toBe('$136,056M')
    expect(fcfB?.cells[1].formattedValue).toBe('$136.06B')
    expect(mapSecCashFlowStatement(response, 'millions').snapshot).toEqual(
      snapshotM,
    )
  })

  it('returns Unavailable when operating cash flow or CapEx is null', () => {
    const response = makeCashFlowResponse()
    response.years[1].netCashFromOperatingActivities = cfVal(
      null,
      '2024-09-29',
      '2025-09-27',
    )
    response.years[0].propertyPlantAndEquipmentPurchases = cfVal(
      null,
      '2025-09-28',
      '2026-09-26',
    )

    const snapshot = calculateSecCashFlowSnapshot(response, 'millions')
    const fcf = snapshot.rows.find((row) => row.id === 'freeCashFlow')

    expect(fcf?.cells.map((cell) => cell.formattedValue)).toEqual([
      'Unavailable',
      'Unavailable',
    ])
  })
})

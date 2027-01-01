import { describe, expect, it, vi } from 'vitest'
import { SecFetchError } from './secIncomeStatement'
import {
  adaptMultiCompanyIncomeStatement,
  fetchSecCompanyBalanceSheet,
  fetchSecCompanyCashFlow,
  fetchSecCompanyIncomeStatement,
  fetchSecCompanyValuationInputs,
  isValidMultiCompanyBalanceSheetResponse,
  isValidMultiCompanyCashFlowResponse,
  isValidMultiCompanyIncomeStatementResponse,
  isValidMultiCompanyValuationInputsResponse,
  isValidTickerSearchResponse,
  normalizeSecRouteTicker,
  searchSecCompanies,
  shouldRunSecSearch,
} from './secMultiCompany'
import { secMultiCompanyStatementsSample } from '../lib/fixtures/sec-multi-company-statements-sample'
import {
  parseSecMultiCompanyBalanceSheet,
  parseSecMultiCompanyCashFlow,
  parseSecMultiCompanyValuationInputs,
} from '../lib/secMultiCompanyStatements'
import type { SecMultiCompanyIncomeStatementResponse } from '../types/secMultiCompany'

function makeMultiCompanyResponse(
  overrides: Partial<SecMultiCompanyIncomeStatementResponse> = {},
): SecMultiCompanyIncomeStatementResponse {
  return {
    ticker: 'MSFT',
    cik: '0000789019',
    companyName: 'Microsoft Corporation',
    years: [
      {
        fiscalYear: 2025,
        periodEnd: '2025-06-30',
        revenue: {
          value: 281_724_000_000,
          unit: 'USD',
          source: {
            tag: 'RevenueFromContractWithCustomerExcludingAssessedTax',
            form: '10-K',
            accessionNumber: '0000950170-25-100235',
            filed: '2025-07-30',
            filingUrl:
              'https://www.sec.gov/Archives/edgar/data/789019/000095017025100235/0000950170-25-100235-index.html',
            periodStart: '2024-07-01',
            periodEnd: '2025-06-30',
          },
        },
        operatingIncome: {
          value: 128_528_000_000,
          unit: 'USD',
          source: {
            tag: 'OperatingIncomeLoss',
            form: '10-K',
            accessionNumber: '0000950170-25-100235',
            filed: '2025-07-30',
            filingUrl:
              'https://www.sec.gov/Archives/edgar/data/789019/000095017025100235/0000950170-25-100235-index.html',
            periodStart: '2024-07-01',
            periodEnd: '2025-06-30',
          },
        },
        netIncome: {
          value: null,
          unit: null,
          source: null,
        },
      },
    ],
    ...overrides,
  }
}

describe('shouldRunSecSearch and normalizeSecRouteTicker', () => {
  it('requires at least 2 trimmed characters before searching SEC', () => {
    expect(shouldRunSecSearch('')).toBe(false)
    expect(shouldRunSecSearch('   ')).toBe(false)
    expect(shouldRunSecSearch('a')).toBe(false)
    expect(shouldRunSecSearch('  m  ')).toBe(false)
    expect(shouldRunSecSearch('ms')).toBe(true)
    expect(shouldRunSecSearch('BRK.B')).toBe(true)
  })

  it('normalizes valid tickers and rejects invalid ticker strings', () => {
    expect(normalizeSecRouteTicker(' msft ')).toBe('MSFT')
    expect(normalizeSecRouteTicker('brk.b')).toBe('BRK.B')
    expect(normalizeSecRouteTicker('bf-b')).toBe('BF-B')
    expect(normalizeSecRouteTicker('')).toBeNull()
    expect(normalizeSecRouteTicker('MSFT/../../etc')).toBeNull()
    expect(normalizeSecRouteTicker('TOO_LONG_TICKER_123')).toBeNull()
  })
})

describe('multi-company validation', () => {
  it('validates search matches and rejects malformed entries', () => {
    expect(
      isValidTickerSearchResponse([
        { ticker: 'MSFT', cik: '0000789019', title: 'Microsoft Corp' },
        { ticker: 'WMT', cik: '0000104169', title: 'Walmart Inc.', extra: true },
      ]),
    ).toBe(true)
    expect(isValidTickerSearchResponse({ results: [] })).toBe(false)
    expect(
      isValidTickerSearchResponse([{ ticker: 'MSFT', cik: '', title: 'Microsoft' }]),
    ).toBe(false)
  })

  it('validates income statement payloads including extra unknown fields and rejects bad rows', () => {
    const valid = makeMultiCompanyResponse()
    const withExtra = {
      ...valid,
      years: [{ ...valid.years[0], futureMetric: { value: null, unit: null, source: null } }],
    }

    expect(isValidMultiCompanyIncomeStatementResponse(withExtra)).toBe(true)
    expect(
      isValidMultiCompanyIncomeStatementResponse({
        ...valid,
        years: [{ ...valid.years[0], periodEnd: '2025-02-31' }],
      }),
    ).toBe(false)
    expect(
      isValidMultiCompanyIncomeStatementResponse({
        ...valid,
        years: [
          {
            ...valid.years[0],
            revenue: {
              ...valid.years[0].revenue,
              source: {
                ...valid.years[0].revenue.source!,
                periodStart: 'bad-date',
              },
            },
          },
        ],
      }),
    ).toBe(false)
    expect(
      isValidMultiCompanyIncomeStatementResponse({
        ...valid,
        years: [
          {
            ...valid.years[0],
            operatingIncome: { value: 123, unit: null, source: null },
          },
        ],
      }),
    ).toBe(false)
  })
})

describe('adaptMultiCompanyIncomeStatement', () => {
  it('maps flat periodStart/periodEnd to nested period and preserves null values', () => {
    const multi = makeMultiCompanyResponse()
    const adapted = adaptMultiCompanyIncomeStatement(multi)

    expect(adapted.companyName).toBe('Microsoft Corporation')
    expect(adapted.years).toHaveLength(1)
    expect(adapted.years[0].fiscalYear).toBe(2025)
    expect(adapted.years[0].periodEnd).toBe('2025-06-30')
    expect(adapted.years[0].revenue.value).toBe(281_724_000_000)
    expect(adapted.years[0].revenue.source?.period).toEqual({
      start: '2024-07-01',
      end: '2025-06-30',
    })
    expect(adapted.years[0].netIncome).toEqual({
      value: null,
      unit: null,
      source: null,
    })
  })
})

describe('multi-company balance sheet and cash flow fetchers', () => {
  const msftSnapshot = secMultiCompanyStatementsSample.companyFacts.MSFT
  const balance = parseSecMultiCompanyBalanceSheet(
    msftSnapshot,
    'MSFT',
    '0000789019',
  )
  const cashFlow = parseSecMultiCompanyCashFlow(
    msftSnapshot,
    'MSFT',
    '0000789019',
  )

  it('validates instant balance facts without period starts and validates debt components', () => {
    expect(isValidMultiCompanyBalanceSheetResponse(balance)).toBe(true)
    const validCashSource =
      balance.years[0]?.cashAndCashEquivalents.source
    if (!validCashSource) throw new Error('MSFT cash source missing.')
    expect(validCashSource).not.toHaveProperty('periodStart')

    const invalid = structuredClone(balance)
    const cashSource = invalid.years[0]?.cashAndCashEquivalents.source
    if (!cashSource) throw new Error('MSFT cash source missing.')
    Object.assign(cashSource, { periodStart: '2025-06-30' })
    expect(isValidMultiCompanyBalanceSheetResponse(invalid)).toBe(false)

    const invalidComponent = structuredClone(balance)
    const debtComponent = invalidComponent.years[0]?.longTermDebt.components[0]
    if (!debtComponent) throw new Error('MSFT debt component missing.')
    Object.assign(debtComponent, { source: null })
    expect(isValidMultiCompanyBalanceSheetResponse(invalidComponent)).toBe(false)
  })

  it('validates duration cash flow sources and fetches both statement endpoints', async () => {
    expect(isValidMultiCompanyCashFlowResponse(cashFlow)).toBe(true)
    expect(cashFlow.years[0]?.operatingCashFlow.source).toMatchObject({
      periodStart: '2024-07-01',
      periodEnd: '2025-06-30',
    })

    const balanceFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json(balance))
    await expect(
      fetchSecCompanyBalanceSheet('msft', { fetchImpl: balanceFetch }),
    ).resolves.toEqual(balance)
    expect(balanceFetch).toHaveBeenCalledWith(
      '/api/sec/MSFT/balance-sheet',
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    )

    const cashFlowFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json(cashFlow))
    await expect(
      fetchSecCompanyCashFlow('msft', { fetchImpl: cashFlowFetch }),
    ).resolves.toEqual(cashFlow)
    expect(cashFlowFetch).toHaveBeenCalledWith(
      '/api/sec/MSFT/cash-flow',
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    )

    const invalidFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json({
          ...balance,
          years: [{ ...balance.years[0], inventory: null }],
        }),
      )
    await expect(
      fetchSecCompanyBalanceSheet('MSFT', { fetchImpl: invalidFetch }),
    ).rejects.toMatchObject({ kind: 'invalid-response', status: 200 })
  })
})

describe('multi-company valuation inputs', () => {
  const valuation = {
    ...parseSecMultiCompanyValuationInputs(
      secMultiCompanyStatementsSample.companyFacts.MSFT,
      'MSFT',
      '0000789019',
    ),
    industry: {
      sicCode: '3571',
      sicDescription: 'Electronic Computers',
      dcfEligibility: 'eligible' as const,
    },
  }

  it('validates SEC inputs and rejects malformed classification metadata', () => {
    expect(isValidMultiCompanyValuationInputsResponse(valuation)).toBe(true)
    expect(
      isValidMultiCompanyValuationInputsResponse({
        ...valuation,
        industry: { ...valuation.industry, sicCode: 'bad' },
      }),
    ).toBe(false)
  })

  it('fetches validated valuation inputs for a normalized ticker', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json(valuation))

    await expect(
      fetchSecCompanyValuationInputs('msft', { fetchImpl }),
    ).resolves.toEqual(valuation)
    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/sec/MSFT/valuation-inputs',
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    )
  })
})

describe('searchSecCompanies and fetchSecCompanyIncomeStatement', () => {
  it('skips network fetch for queries shorter than 2 characters', async () => {
    const fetchImpl = vi.fn<typeof fetch>()
    await expect(searchSecCompanies('m', { fetchImpl })).resolves.toEqual([])
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('encodes search queries and handles 429 and network errors', async () => {
    const okFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json([
          { ticker: 'BRK.B', cik: '0001067983', title: 'BERKSHIRE HATHAWAY INC' },
        ]),
      )
    await expect(
      searchSecCompanies(' berkshire hathaway ', { fetchImpl: okFetch }),
    ).resolves.toEqual([
      { ticker: 'BRK.B', cik: '0001067983', title: 'BERKSHIRE HATHAWAY INC' },
    ])
    expect(okFetch).toHaveBeenCalledWith(
      '/api/sec/search?q=berkshire%20hathaway',
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    )

    const rateLimitFetch = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json(
        { error: 'SEC rate limit reached. Try again later.' },
        { status: 429, headers: { 'Retry-After': '12' } },
      ),
    )
    await expect(
      searchSecCompanies('microsoft', { fetchImpl: rateLimitFetch }),
    ).rejects.toMatchObject({
      kind: 'rate-limit',
      status: 429,
      retryAfterSeconds: 12,
    })

    const networkFetch = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new TypeError('Offline'))
    await expect(
      searchSecCompanies('walmart', { fetchImpl: networkFetch }),
    ).rejects.toBeInstanceOf(SecFetchError)
  })

  it('fetches company statements with encoded tickers and handles 400, 404, 429, 502, and invalid JSON', async () => {
    const payload = makeMultiCompanyResponse({ ticker: 'BRK.B' })
    const okFetch = vi.fn<typeof fetch>().mockResolvedValue(Response.json(payload))
    await expect(
      fetchSecCompanyIncomeStatement('brk.b', { fetchImpl: okFetch }),
    ).resolves.toEqual(payload)
    expect(okFetch).toHaveBeenCalledWith(
      '/api/sec/BRK.B/income-statement',
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    )

    const badTickerFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ error: 'Invalid ticker.' }, { status: 400 }))
    await expect(
      fetchSecCompanyIncomeStatement('BAD!', { fetchImpl: badTickerFetch }),
    ).rejects.toMatchObject({ kind: 'http', status: 400, message: 'Invalid ticker.' })

    const notFoundFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json(
          { error: 'Ticker was not found in the SEC company directory.' },
          { status: 404 },
        ),
      )
    await expect(
      fetchSecCompanyIncomeStatement('ZZZZ', { fetchImpl: notFoundFetch }),
    ).rejects.toMatchObject({ kind: 'http', status: 404 })

    const rateLimitFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json(
          { error: 'SEC rate limit reached. Try again later.' },
          { status: 429, headers: { 'Retry-After': '30' } },
        ),
      )
    await expect(
      fetchSecCompanyIncomeStatement('WMT', { fetchImpl: rateLimitFetch }),
    ).rejects.toMatchObject({
      kind: 'rate-limit',
      status: 429,
      retryAfterSeconds: 30,
    })

    const badGatewayFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json(
          { error: 'Unable to load SEC income statement data.' },
          { status: 502 },
        ),
      )
    await expect(
      fetchSecCompanyIncomeStatement('MSFT', { fetchImpl: badGatewayFetch }),
    ).rejects.toMatchObject({ kind: 'http', status: 502 })

    const htmlFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('<html>oops</html>', { status: 200 }))
    await expect(
      fetchSecCompanyIncomeStatement('MSFT', { fetchImpl: htmlFetch }),
    ).rejects.toMatchObject({ kind: 'invalid-response', status: 200 })
  })
})

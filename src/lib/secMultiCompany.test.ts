import { afterEach, describe, expect, it, vi } from 'vitest'
import savedMultiCompanySample from './fixtures/sec-multi-company-sample.json'
import {
  classifySecCompanySic,
  createCachedSecMultiCompanyClient,
  parseSecCompanySubmissions,
  parseSecCompanyTickerDirectory,
  parseSecMultiCompanyIncomeStatement,
  searchSecCompanies,
  SecMultiCompanyRateLimitError,
} from './secMultiCompany'
import type { SecMultiCompanyFactsSnapshot } from '../types/secMultiCompany'

const fixture = savedMultiCompanySample as unknown as {
  companyTickers: unknown
  companyFacts: Record<string, SecMultiCompanyFactsSnapshot>
}

describe('SEC multi-company parser', () => {
  it('normalizes ticker-directory CIKs and searches by ticker or company title', () => {
    const directory = parseSecCompanyTickerDirectory(fixture.companyTickers)

    expect(directory.lookup('wmt')).toEqual({
      ticker: 'WMT',
      cik: '0000104169',
      title: 'Walmart Inc.',
    })
    expect(searchSecCompanies(directory, 'nvidia')).toEqual([
      { ticker: 'NVDA', cik: '0001045810', title: 'NVIDIA CORP' },
    ])
  })

  it('labels five annual periods with the calendar year of period end', () => {
    const walmart = parseSecMultiCompanyIncomeStatement(
      fixture.companyFacts.WMT,
      'wmt',
      '0000104169',
    )
    const nvidia = parseSecMultiCompanyIncomeStatement(
      fixture.companyFacts.NVDA,
      'NVDA',
      '0001045810',
    )

    expect(walmart.years).toHaveLength(5)
    expect(walmart.years.at(-1)).toMatchObject({
      fiscalYear: 2026,
      periodEnd: '2026-01-31',
    })
    expect(nvidia.years.find((year) => year.periodEnd === '2025-01-26'))
      .toMatchObject({ fiscalYear: 2025 })
  })

  it('matches class-share tickers whether the search uses a dot or hyphen', () => {
    const hyphenDirectory = parseSecCompanyTickerDirectory({
      '0': {
        cik_str: 1067983,
        ticker: 'BRK-B',
        title: 'Berkshire Hathaway Inc.',
      },
    })
    const dotDirectory = parseSecCompanyTickerDirectory({
      '0': {
        cik_str: 1067983,
        ticker: 'BRK.B',
        title: 'Berkshire Hathaway Inc.',
      },
    })

    expect(searchSecCompanies(hyphenDirectory, 'BRK.B')).toMatchObject([
      { ticker: 'BRK-B', cik: '0001067983' },
    ])
    expect(searchSecCompanies(dotDirectory, 'BRK-B')).toMatchObject([
      { ticker: 'BRK.B', cik: '0001067983' },
    ])
  })

  it('deduplicates search results by CIK and prefers the common ticker', () => {
    const directory = parseSecCompanyTickerDirectory({
      '0': {
        cik_str: 19617,
        ticker: 'JPM-PD',
        title: 'JPMORGAN CHASE & CO.',
      },
      '1': {
        cik_str: 19617,
        ticker: 'JPM-PC',
        title: 'JPMORGAN CHASE & CO.',
      },
      '2': {
        cik_str: 19617,
        ticker: 'JPM',
        title: 'JPMORGAN CHASE & CO.',
      },
      '3': {
        cik_str: 18230,
        ticker: 'JPMB',
        title: 'JPMORGAN BANCORP',
      },
    })

    const results = searchSecCompanies(directory, 'JPM')

    expect(results).toEqual([
      { ticker: 'JPM', cik: '0000019617', title: 'JPMORGAN CHASE & CO.' },
      { ticker: 'JPMB', cik: '0000018230', title: 'JPMORGAN BANCORP' },
    ])
    expect(directory.lookup('JPM-PC')).toMatchObject({
      cik: '0000019617',
      ticker: 'JPM-PC',
    })
  })

  it('uses NetIncomeLoss and does not substitute the different ProfitLoss measure', () => {
    const walmart = parseSecMultiCompanyIncomeStatement(
      fixture.companyFacts.WMT,
      'WMT',
      '0000104169',
    )
    const latest = walmart.years.at(-1)

    expect(latest?.netIncome).toMatchObject({
      value: 21_893_000_000,
      unit: 'USD',
      source: { tag: 'NetIncomeLoss' },
    })
    expect(latest?.netIncome.value).not.toBe(22_270_000_000)
  })

  it('lets a later 10-K/A using an alternate tag restate an earlier value', () => {
    const changed = structuredClone(fixture.companyFacts.WMT)
    const concepts = changed.facts['us-gaap']
    const alternate = concepts?.Revenues?.units?.USD
    if (!alternate) throw new Error('Revenue fixture is missing the alternate tag.')

    alternate.push({
      ...alternate[0],
      start: '2025-02-01',
      end: '2026-01-31',
      val: 699_000_000_000,
      accn: '0000104169-26-999999',
      form: '10-K/A',
      filed: '2026-04-01',
    })

    const parsed = parseSecMultiCompanyIncomeStatement(
      changed,
      'WMT',
      '0000104169',
    )
    expect(parsed.years.at(-1)?.revenue).toMatchObject({
      value: 699_000_000_000,
      source: { tag: 'Revenues', form: '10-K/A' },
    })
  })

  it('ignores 90-day duration facts and keeps missing metrics null', () => {
    const changed = structuredClone(fixture.companyFacts.WMT)
    const revenueFacts =
      changed.facts['us-gaap']?.RevenueFromContractWithCustomerExcludingAssessedTax
        ?.units?.USD
    if (!revenueFacts?.[0]) throw new Error('Revenue fixture is missing.')
    revenueFacts.push({
      ...revenueFacts[0],
      start: '2025-11-01',
      end: '2026-01-31',
      val: 999_000_000_000,
      accn: '0000104169-26-999998',
      form: '10-K',
      filed: '2026-03-14',
    })
    delete changed.facts['us-gaap']?.OperatingIncomeLoss

    const parsed = parseSecMultiCompanyIncomeStatement(
      changed,
      'WMT',
      '0000104169',
    )
    expect(parsed.years.at(-1)?.revenue.value).toBe(706_413_000_000)
    expect(parsed.years.at(-1)?.operatingIncome).toEqual({
      value: null,
      unit: null,
      source: null,
    })
  })

  it('rejects a facts response for a different CIK', () => {
    expect(() =>
      parseSecMultiCompanyIncomeStatement(
        fixture.companyFacts.WMT,
        'WMT',
        '0001045810',
      ),
    ).toThrow('Company facts do not match the requested company.')
  })

  it('classifies SEC SIC codes for DCF eligibility and validates submissions identity', () => {
    expect(classifySecCompanySic('6021')).toBe('bank')
    expect(classifySecCompanySic('6311')).toBe('insurer')
    expect(classifySecCompanySic('6798')).toBe('reit')
    expect(classifySecCompanySic('3571')).toBe('eligible')
    expect(classifySecCompanySic(null)).toBe('unknown')
    expect(classifySecCompanySic('bad')).toBe('unknown')

    expect(
      parseSecCompanySubmissions(
        {
          cik: '789019',
          sic: '3571',
          sicDescription: 'Electronic Computers',
        },
        '0000789019',
      ),
    ).toEqual({
      cik: '0000789019',
      sicCode: '3571',
      sicDescription: 'Electronic Computers',
    })
    expect(() =>
      parseSecCompanySubmissions(
        { cik: '104169', sic: '5331' },
        '0000789019',
      ),
    ).toThrow('SEC returned invalid company submissions.')
  })
})

describe('SEC multi-company client', () => {
  afterEach(() => vi.restoreAllMocks())

  it('fails fast while a 429 cooldown is active', async () => {
    let now = 1_000
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(null, { status: 429, headers: { 'Retry-After': '42' } }),
    )
    const sleep = vi.fn(async () => undefined)
    const client = createCachedSecMultiCompanyClient({
      fetchImpl,
      now: () => now,
      sleep,
      minUpstreamIntervalMs: 0,
    })

    await expect(client.loadTickerDirectory('test agent')).rejects.toMatchObject({
      retryAfterSeconds: 42,
    })
    now += 500
    await expect(client.loadTickerDirectory('test agent')).rejects.toBeInstanceOf(
      SecMultiCompanyRateLimitError,
    )
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(sleep).not.toHaveBeenCalled()
  })

  it('loads and caches SEC company submissions metadata by CIK', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        cik: '789019',
        sic: '3571',
        sicDescription: 'Electronic Computers',
      }),
    )
    const client = createCachedSecMultiCompanyClient({
      fetchImpl,
      minUpstreamIntervalMs: 0,
    })

    await expect(
      client.loadCompanySubmissions('test agent', '0000789019'),
    ).resolves.toEqual({
      cik: '0000789019',
      sicCode: '3571',
      sicDescription: 'Electronic Computers',
    })
    await client.loadCompanySubmissions('test agent', '789019')

    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://data.sec.gov/submissions/CIK0000789019.json',
      expect.objectContaining({
        headers: {
          Accept: 'application/json',
          'User-Agent': 'test agent',
        },
        signal: expect.any(AbortSignal),
      }),
    )
  })
})

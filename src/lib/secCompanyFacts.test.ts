import { describe, expect, it, vi } from 'vitest'
import savedAaplCompanyFacts from './fixtures/aapl-companyfacts.json'
import {
  createCachedAaplIncomeStatementLoader,
  parseAaplCompanyFacts,
  SecRateLimitError,
  SEC_COMPANY_FACTS_URL,
  type SecCompanyFactsSnapshot,
} from './secCompanyFacts'

const snapshot = savedAaplCompanyFacts as unknown as SecCompanyFactsSnapshot

describe('parseAaplCompanyFacts', () => {
  it('returns five annual periods selected by period end and values checked against Apple 10-Ks', () => {
    // FY 2022 values are $394,328m / $119,437m / $99,803m in Apple's 2024 10-K, statement of operations (p. 29):
    // https://www.sec.gov/Archives/edgar/data/320193/000032019324000123/aapl-20240928.htm
    // FY 2023 values are $383,285m / $114,301m / $96,995m in Apple's 2025 10-K, statement of operations (p. 29):
    // https://www.sec.gov/Archives/edgar/data/320193/000032019325000079/aapl-20250927.htm
    // FY 2024-2026 values are $391,035m / $123,216m / $93,736m; $416,161m / $133,050m / $112,010m; and $478,834m / $158,063m / $132,175m in Apple's 2026 10-K, statement of operations (p. 32):
    // https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/aapl-20260926.htm
    // SEC Company Facts reports USD; the expected values below convert each filing's USD-million amount with × 1,000,000.
    const expected = [
      {
        fiscalYear: 2022,
        periodEnd: '2022-09-24',
        revenue: 394_328_000_000,
        operatingIncome: 119_437_000_000,
        netIncome: 99_803_000_000,
      },
      {
        fiscalYear: 2023,
        periodEnd: '2023-09-30',
        revenue: 383_285_000_000,
        operatingIncome: 114_301_000_000,
        netIncome: 96_995_000_000,
      },
      {
        fiscalYear: 2024,
        periodEnd: '2024-09-28',
        revenue: 391_035_000_000,
        operatingIncome: 123_216_000_000,
        netIncome: 93_736_000_000,
      },
      {
        fiscalYear: 2025,
        periodEnd: '2025-09-27',
        revenue: 416_161_000_000,
        operatingIncome: 133_050_000_000,
        netIncome: 112_010_000_000,
      },
      {
        fiscalYear: 2026,
        periodEnd: '2026-09-26',
        revenue: 478_834_000_000,
        operatingIncome: 158_063_000_000,
        netIncome: 132_175_000_000,
      },
    ]

    const actual = parseAaplCompanyFacts(snapshot)

    expect(actual.years).toHaveLength(5)
    expect(
      actual.years.map((year) => ({
        fiscalYear: year.fiscalYear,
        periodEnd: year.periodEnd,
        revenue: year.revenue.value,
        operatingIncome: year.operatingIncome.value,
        netIncome: year.netIncome.value,
      })),
    ).toEqual(expected)
  })

  it('keeps the latest filed fact and its filing link for each period', () => {
    const actual = parseAaplCompanyFacts(snapshot)

    expect(actual.years[0].fiscalYear).toBe(2022)
    expect(actual.years[0].revenue.source).toMatchObject({
      tag: 'RevenueFromContractWithCustomerExcludingAssessedTax',
      form: '10-K',
      accessionNumber: '0000320193-24-000123',
      filed: '2024-11-01',
      filingUrl:
        'https://www.sec.gov/Archives/edgar/data/320193/000032019324000123/0000320193-24-000123-index.html',
      period: { start: '2021-09-26', end: '2022-09-24' },
    })
    expect(actual.years[1].revenue.source?.accessionNumber).toBe(
      '0000320193-25-000079',
    )
    expect(actual.years[2].revenue.source?.accessionNumber).toBe(
      '0000320193-26-000026',
    )
  })

  it('uses an alternate XBRL tag when the preferred tag is absent for a year', () => {
    const changedTags = structuredClone(snapshot)
    const factsByTag = changedTags.facts['us-gaap']
    const preferredTag =
      factsByTag?.RevenueFromContractWithCustomerExcludingAssessedTax

    if (!preferredTag?.units?.USD) throw new Error('Fixture revenue facts missing.')

    const priorPeriodFacts = preferredTag.units.USD.filter(
      (fact) => fact.end === '2022-09-24',
    )
    factsByTag!['RevenueFromContractWithCustomerExcludingAssessedTax'] = {
      ...preferredTag,
      units: {
        ...preferredTag.units,
        USD: preferredTag.units.USD.filter(
          (fact) => fact.end !== '2022-09-24',
        ),
      },
    }
    factsByTag!.SalesRevenueNet = { units: { USD: priorPeriodFacts } }

    const fy2022 = parseAaplCompanyFacts(changedTags).years[0]

    expect(fy2022.revenue.value).toBe(394_328_000_000)
    expect(fy2022.revenue.source?.tag).toBe('SalesRevenueNet')
  })

  it('returns null when a line item is absent and ignores non-annual filings', () => {
    const incomplete = structuredClone(snapshot)
    const netIncomeFacts = incomplete.facts['us-gaap']?.NetIncomeLoss?.units?.USD
    const operatingFacts =
      incomplete.facts['us-gaap']?.OperatingIncomeLoss?.units?.USD

    if (!netIncomeFacts || !operatingFacts) {
      throw new Error('Fixture income facts missing.')
    }

    incomplete.facts['us-gaap']!.NetIncomeLoss!.units!.USD = netIncomeFacts.filter(
      (fact) => fact.end !== '2023-09-30',
    )
    operatingFacts.push({
      start: '2025-09-28',
      end: '2026-09-26',
      val: 1,
      accn: '0000000000-26-999999',
      form: '10-Q',
      filed: '2026-12-31',
    })

    const actual = parseAaplCompanyFacts(incomplete)
    const fy2023 = actual.years.find((year) => year.fiscalYear === 2023)
    const fy2026 = actual.years.find((year) => year.fiscalYear === 2026)

    expect(fy2023?.netIncome).toEqual({ value: null, unit: null, source: null })
    expect(fy2026?.operatingIncome.value).toBe(158_063_000_000)
    expect(fy2026?.operatingIncome.source?.form).toBe('10-K')
  })
})

describe('createCachedAaplIncomeStatementLoader', () => {
  it('caches successful responses and never includes the User-Agent in its data', async () => {
    const userAgent = 'Equity Research app research@example.com'
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(snapshot), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    const load = createCachedAaplIncomeStatementLoader({ fetchImpl })

    const [first, second] = await Promise.all([load(userAgent), load(userAgent)])

    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(fetchImpl).toHaveBeenCalledWith(
      SEC_COMPANY_FACTS_URL,
      expect.objectContaining({
        headers: {
          Accept: 'application/json',
          'User-Agent': userAgent,
        },
      }),
    )
    expect(second).toEqual(first)
    expect(JSON.stringify(first)).not.toContain(userAgent)
  })

  it('waits for Retry-After after a 429 response', async () => {
    let currentTime = 0
    const sleep = vi.fn(async (milliseconds: number) => {
      currentTime += milliseconds
    })
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(null, {
          status: 429,
          headers: { 'Retry-After': '3' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(snapshot), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
    const load = createCachedAaplIncomeStatementLoader({
      fetchImpl,
      now: () => currentTime,
      sleep,
    })

    await expect(load('Equity Research app research@example.com')).rejects.toBeInstanceOf(
      SecRateLimitError,
    )
    const response = await load('Equity Research app research@example.com')

    expect(response.years).toHaveLength(5)
    expect(sleep).toHaveBeenCalledWith(3000)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })
})

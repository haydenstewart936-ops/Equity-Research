import { describe, expect, it, vi } from 'vitest'
import savedAaplCompanyFacts from './fixtures/aapl-statements-companyfacts.json'
import {
  createCachedAaplCompanyStatementsLoader,
  parseAaplCompanyStatements,
} from './secCompanyStatements'
import type { SecCompanyFactsSnapshot } from './secCompanyFacts'

const snapshot = savedAaplCompanyFacts as unknown as SecCompanyFactsSnapshot

describe('parseAaplCompanyStatements', () => {
  it('returns five annual balance sheets and cash flow statements with filing-checked FY 2026 values', () => {
    const actual = parseAaplCompanyStatements(snapshot)
    const balance2026 = actual.balanceSheet.years.find(
      (year) => year.fiscalYear === 2026,
    )
    const cashFlow2026 = actual.cashFlowStatement.years.find(
      (year) => year.fiscalYear === 2026,
    )

    expect(actual.balanceSheet.years).toHaveLength(5)
    expect(actual.cashFlowStatement.years).toHaveLength(5)
    expect(balance2026).toMatchObject({
      periodEnd: '2026-09-26',
      totalCurrentAssets: { value: 173_857_000_000, unit: 'USD' },
      totalAssets: { value: 404_548_000_000, unit: 'USD' },
      totalLiabilities: { value: 292_455_000_000, unit: 'USD' },
      totalShareholdersEquity: { value: 112_093_000_000, unit: 'USD' },
    })
    expect(cashFlow2026).toMatchObject({
      periodEnd: '2026-09-26',
      netIncome: { value: 132_175_000_000, unit: 'USD' },
      netCashFromOperatingActivities: { value: 145_097_000_000, unit: 'USD' },
      marketableSecuritiesPurchases: { value: -54_945_000_000, unit: 'USD' },
      accountsReceivableChange: { value: -3_994_000_000, unit: 'USD' },
      netCashFromInvestingActivities: { value: -17_280_000_000, unit: 'USD' },
      netCashFromFinancingActivities: { value: -127_446_000_000, unit: 'USD' },
      netChangeInCash: { value: 371_000_000, unit: 'USD' },
    })
  })

  it('selects instant balance facts and ignores 90-day duration facts', () => {
    const changed = structuredClone(snapshot)
    const usGaap = changed.facts['us-gaap']
    const totalAssets = usGaap?.Assets?.units?.USD
    const operatingCash =
      usGaap?.NetCashProvidedByUsedInOperatingActivities?.units?.USD

    if (!totalAssets || !operatingCash) {
      throw new Error('Fixture balance sheet or cash flow facts missing.')
    }

    const totalAssets2026 = totalAssets.find(
      (fact) => fact.end === '2026-09-26',
    )
    const operatingCash2026 = operatingCash.find(
      (fact) => fact.end === '2026-09-26',
    )
    if (!totalAssets2026 || !operatingCash2026) {
      throw new Error('FY 2026 fixture facts missing.')
    }

    totalAssets.push({
      ...totalAssets2026,
      start: '2026-06-28',
      val: 999_000_000_000,
      accn: '0000320193-26-999991',
      filed: '2026-12-30',
    })
    operatingCash.push({
      ...operatingCash2026,
      start: '2026-06-28',
      val: 999_000_000_000,
      accn: '0000320193-26-999992',
      filed: '2026-12-30',
    })

    const actual = parseAaplCompanyStatements(changed)
    const balance2026 = actual.balanceSheet.years.find(
      (year) => year.fiscalYear === 2026,
    )
    const cashFlow2026 = actual.cashFlowStatement.years.find(
      (year) => year.fiscalYear === 2026,
    )

    expect(totalAssets2026.start).toBeUndefined()
    expect(balance2026?.totalAssets.value).toBe(404_548_000_000)
    expect(balance2026?.totalAssets.source?.accessionNumber).toBe(
      totalAssets2026.accn,
    )
    expect(cashFlow2026?.netCashFromOperatingActivities.value).toBe(
      145_097_000_000,
    )
    expect(cashFlow2026?.netCashFromOperatingActivities.source?.accessionNumber).toBe(
      operatingCash2026.accn,
    )
  })

  it('uses changed 10-K/A values when they are the latest facts for a period', () => {
    const restated = structuredClone(snapshot)
    const totalAssets = restated.facts['us-gaap']?.Assets?.units?.USD
    const operatingCash =
      restated.facts['us-gaap']
        ?.NetCashProvidedByUsedInOperatingActivities?.units?.USD
    const originalAssets = totalAssets?.find(
      (fact) => fact.end === '2025-09-27',
    )
    const originalCash = operatingCash?.find(
      (fact) => fact.end === '2025-09-27',
    )

    if (!totalAssets || !operatingCash || !originalAssets || !originalCash) {
      throw new Error('Fixture FY 2025 facts missing.')
    }

    totalAssets.push({
      ...originalAssets,
      val: 400_000_000_000,
      accn: '0000320193-26-999993',
      form: '10-K/A',
      filed: '2026-12-30',
    })
    operatingCash.push({
      ...originalCash,
      val: 150_000_000_000,
      accn: '0000320193-26-999994',
      form: '10-K/A',
      filed: '2026-12-30',
    })

    const actual = parseAaplCompanyStatements(restated)
    const balance2025 = actual.balanceSheet.years.find(
      (year) => year.fiscalYear === 2025,
    )
    const cashFlow2025 = actual.cashFlowStatement.years.find(
      (year) => year.fiscalYear === 2025,
    )

    expect(balance2025?.totalAssets).toMatchObject({
      value: 400_000_000_000,
      source: { form: '10-K/A', accessionNumber: '0000320193-26-999993' },
    })
    expect(cashFlow2025?.netCashFromOperatingActivities).toMatchObject({
      value: 150_000_000_000,
      source: { form: '10-K/A', accessionNumber: '0000320193-26-999994' },
    })
  })

  it('keeps missing facts null', () => {
    const incomplete = structuredClone(snapshot)
    const inventory = incomplete.facts['us-gaap']?.InventoryNet?.units?.USD
    const dividends = incomplete.facts['us-gaap']?.PaymentsOfDividends?.units?.USD

    if (!inventory || !dividends) {
      throw new Error('Fixture inventory or dividend facts missing.')
    }

    incomplete.facts['us-gaap']!.InventoryNet!.units!.USD = inventory.filter(
      (fact) => fact.end !== '2026-09-26',
    )
    incomplete.facts['us-gaap']!.PaymentsOfDividends!.units!.USD =
      dividends.filter((fact) => fact.end !== '2026-09-26')

    const actual = parseAaplCompanyStatements(incomplete)
    const balance2026 = actual.balanceSheet.years.find(
      (year) => year.fiscalYear === 2026,
    )
    const cashFlow2026 = actual.cashFlowStatement.years.find(
      (year) => year.fiscalYear === 2026,
    )

    expect(balance2026?.inventory).toEqual({
      value: null,
      unit: null,
      source: null,
    })
    expect(cashFlow2026?.dividendsPaid).toEqual({
      value: null,
      unit: null,
      source: null,
    })
  })

  it('rejects Company Facts data for a different CIK', () => {
    expect(() =>
      parseAaplCompanyStatements({ ...snapshot, cik: 1 }),
    ).toThrow('SEC Company Facts response did not match Apple')
  })
})

describe('createCachedAaplCompanyStatementsLoader', () => {
  it('caches the parsed statements and sends the contact string to the SEC', async () => {
    const userAgent = 'Equity Research app research@example.com'
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(snapshot), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    const load = createCachedAaplCompanyStatementsLoader({ fetchImpl })

    const [first, second] = await Promise.all([load(userAgent), load(userAgent)])

    expect(first).toEqual(second)
    expect(first.balanceSheet.years).toHaveLength(5)
    expect(first.cashFlowStatement.years).toHaveLength(5)
    expect(fetchImpl).toHaveBeenCalledExactlyOnceWith(
      'https://data.sec.gov/api/xbrl/companyfacts/CIK0000320193.json',
      expect.objectContaining({
        headers: expect.objectContaining({ 'User-Agent': userAgent }),
      }),
    )
  })

  it('fails fast during a 429 cooldown', async () => {
    const now = vi.fn(() => 1_000)
    const sleep = vi.fn(async () => undefined)
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(null, { status: 429, headers: { 'Retry-After': '42' } }),
    )
    const load = createCachedAaplCompanyStatementsLoader({
      fetchImpl,
      now,
      sleep,
    })

    await expect(load('Equity Research app research@example.com')).rejects.toMatchObject({
      name: 'SecRateLimitError',
      retryAfterSeconds: 42,
    })
    await expect(load('Equity Research app research@example.com')).rejects.toMatchObject({
      name: 'SecRateLimitError',
      retryAfterSeconds: 42,
    })

    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(sleep).not.toHaveBeenCalled()
  })
})

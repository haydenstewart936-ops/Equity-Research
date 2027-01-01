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
    const balance2025 = actual.balanceSheet.years.find(
      (year) => year.fiscalYear === 2025,
    )
    const cashFlow2026 = actual.cashFlowStatement.years.find(
      (year) => year.fiscalYear === 2026,
    )

    expect(actual.balanceSheet.years).toHaveLength(5)
    expect(actual.cashFlowStatement.years).toHaveLength(5)
    expect(balance2026).toMatchObject({
      periodEnd: '2026-09-26',
      totalCurrentAssets: { value: 173_857_000_000, unit: 'USD' },
      noncurrentIntangibleAssets: { value: 20_278_000_000, unit: 'USD' },
      totalAssets: { value: 404_548_000_000, unit: 'USD' },
      totalLiabilities: { value: 292_455_000_000, unit: 'USD' },
      totalShareholdersEquity: { value: 112_093_000_000, unit: 'USD' },
    })
    expect(balance2025?.noncurrentIntangibleAssets).toMatchObject({
      value: 11_093_000_000,
      unit: 'USD',
      source: {
        tag: 'aapl:IntangibleAssetExcludingGoodwillAfterAccumulatedAmortizationNoncurrent',
        form: '10-K',
        accessionNumber: '0000320193-26-000026',
      },
    })
    expect(cashFlow2026).toMatchObject({
      periodEnd: '2026-09-26',
      netIncome: { value: 132_175_000_000, unit: 'USD' },
      netCashFromOperatingActivities: { value: 145_097_000_000, unit: 'USD' },
      marketableSecuritiesPurchases: { value: -54_945_000_000, unit: 'USD' },
      accountsReceivableChange: { value: -3_994_000_000, unit: 'USD' },
      netCashFromInvestingActivities: { value: -17_280_000_000, unit: 'USD' },
      taxWithholdingPaymentsForEquityAwards: {
        value: -6_793_000_000,
        unit: 'USD',
      },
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

  it('uses a newer 10-K/A fact from an alternate tag over an older preferred tag', () => {
    const restated = structuredClone(snapshot)
    const preferredFacts =
      restated.facts['us-gaap']
        ?.CommonStocksIncludingAdditionalPaidInCapital?.units?.USD
    const preferredFact = preferredFacts?.find(
      (fact) => fact.end === '2025-09-27',
    )

    if (!preferredFact) {
      throw new Error('FY 2025 preferred common stock fact missing.')
    }

    restated.facts['us-gaap']!.CommonStockIncludingAdditionalPaidInCapital = {
      units: {
        USD: [
          {
            ...preferredFact,
            val: 120_000_000_000,
            accn: '0000320193-26-999997',
            form: '10-K/A',
            filed: '2026-12-30',
          },
        ],
      },
    }

    const balance2025 = parseAaplCompanyStatements(restated).balanceSheet.years.find(
      (year) => year.fiscalYear === 2025,
    )

    expect(balance2025?.commonStockAndAdditionalPaidInCapital).toMatchObject({
      value: 120_000_000_000,
      source: {
        tag: 'CommonStockIncludingAdditionalPaidInCapital',
        form: '10-K/A',
        accessionNumber: '0000320193-26-999997',
        filed: '2026-12-30',
      },
    })
  })

  it('derives noncurrent intangible assets from standard facts when Company Facts omits the Apple extension', () => {
    const standardOnly = structuredClone(snapshot) as SecCompanyFactsSnapshot & {
      facts: SecCompanyFactsSnapshot['facts'] & { aapl?: unknown }
    }
    delete standardOnly.facts.aapl

    const years = parseAaplCompanyStatements(standardOnly).balanceSheet.years
    const balance2024 = years.find((year) => year.fiscalYear === 2024)
    const balance2025 = years.find((year) => year.fiscalYear === 2025)
    const balance2026 = years.find((year) => year.fiscalYear === 2026)

    expect(balance2024?.noncurrentIntangibleAssets).toEqual({
      value: null,
      unit: null,
      source: null,
    })
    expect(balance2025?.noncurrentIntangibleAssets).toEqual({
      value: 11_093_000_000,
      unit: 'USD',
      source: null,
    })
    expect(balance2026?.noncurrentIntangibleAssets).toEqual({
      value: 20_278_000_000,
      unit: 'USD',
      source: null,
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

  it('reconciles balance sheet and cash flow subtotals to exact $0 diff across FY 2022–FY 2026', () => {
    const actual = parseAaplCompanyStatements(snapshot)
    const sum = (values: Array<number | null>): number =>
      values.reduce<number>((total, value) => total + (value ?? 0), 0)

    expect(actual.balanceSheet.years.map((y) => y.fiscalYear)).toEqual([
      2022, 2023, 2024, 2025, 2026,
    ])
    expect(actual.cashFlowStatement.years.map((y) => y.fiscalYear)).toEqual([
      2022, 2023, 2024, 2025, 2026,
    ])

    const expectedTaxWithholding: Record<number, number> = {
      2022: -6_223_000_000,
      2023: -5_431_000_000,
      2024: -5_441_000_000,
      2025: -5_960_000_000,
      2026: -6_793_000_000,
    }

    for (const bs of actual.balanceSheet.years) {
      const currentAssets = sum([
        bs.cashAndCashEquivalents.value,
        bs.currentMarketableSecurities.value,
        bs.accountsReceivable.value,
        bs.vendorNontradeReceivables.value,
        bs.inventory.value,
        bs.otherCurrentAssets.value,
      ])
      const currentLiabilities = sum([
        bs.accountsPayable.value,
        bs.otherCurrentLiabilities.value,
        bs.deferredRevenue.value,
        bs.commercialPaper.value,
        bs.currentTermDebt.value,
      ])
      const noncurrentLiabilities = sum([
        bs.noncurrentTermDebt.value,
        bs.otherNoncurrentLiabilities.value,
      ])
      const noncurrentAssets = sum([
        bs.noncurrentMarketableSecurities.value,
        bs.propertyPlantAndEquipment.value,
      bs.noncurrentIntangibleAssets.value,
        bs.otherNoncurrentAssets.value,
      ])
      const equity = sum([
        bs.commonStockAndAdditionalPaidInCapital.value,
        bs.retainedEarnings.value,
        bs.accumulatedOtherComprehensiveIncomeLoss.value,
      ])

      expect(currentAssets).toBe(bs.totalCurrentAssets.value)
      expect(noncurrentAssets).toBe(bs.totalNoncurrentAssets.value)
      expect(bs.totalCurrentAssets.value! + bs.totalNoncurrentAssets.value!).toBe(
        bs.totalAssets.value,
      )
      expect(currentLiabilities).toBe(bs.totalCurrentLiabilities.value)
      expect(noncurrentLiabilities).toBe(bs.totalNoncurrentLiabilities.value)
      expect(
        bs.totalCurrentLiabilities.value! + bs.totalNoncurrentLiabilities.value!,
      ).toBe(bs.totalLiabilities.value)
      expect(equity).toBe(bs.totalShareholdersEquity.value)
      expect(bs.totalLiabilities.value! + bs.totalShareholdersEquity.value!).toBe(
        bs.totalLiabilitiesAndStockholdersEquity.value,
      )
      expect(bs.totalAssets.value).toBe(
        bs.totalLiabilitiesAndStockholdersEquity.value,
      )
    }

    for (const cf of actual.cashFlowStatement.years) {
      expect(cf.taxWithholdingPaymentsForEquityAwards.value).toBe(
        expectedTaxWithholding[cf.fiscalYear],
      )

      const operatingCashFlow = sum([
        cf.netIncome.value,
        cf.depreciationAndAmortization.value,
        cf.shareBasedCompensation.value,
        cf.otherNoncashAdjustments.value,
        cf.accountsReceivableChange.value,
        cf.vendorNontradeReceivablesChange.value,
        cf.inventoryChange.value,
        cf.otherOperatingAssetsChange.value,
        cf.accountsPayableChange.value,
        cf.otherOperatingLiabilitiesChange.value,
      ])
      const investingCashFlow = sum([
        cf.marketableSecuritiesPurchases.value,
        cf.marketableSecuritiesMaturities.value,
        cf.marketableSecuritiesSales.value,
        cf.propertyPlantAndEquipmentPurchases.value,
        cf.otherInvestingActivities.value,
      ])
      const financingCashFlow = sum([
        cf.taxWithholdingPaymentsForEquityAwards.value,
        cf.dividendsPaid.value,
        cf.shareRepurchases.value,
        cf.proceedsFromLongTermDebt.value,
        cf.repaymentsOfLongTermDebt.value,
        cf.shortTermDebtNetChangeMoreThanThreeMonths.value,
        cf.shortTermDebtNetChangeThreeMonthsOrLess.value,
        cf.otherFinancingActivities.value,
      ])

      expect(operatingCashFlow).toBe(cf.netCashFromOperatingActivities.value)
      expect(investingCashFlow).toBe(cf.netCashFromInvestingActivities.value)
      expect(financingCashFlow).toBe(cf.netCashFromFinancingActivities.value)
      expect(
        cf.netCashFromOperatingActivities.value! +
          cf.netCashFromInvestingActivities.value! +
          cf.netCashFromFinancingActivities.value!,
      ).toBe(cf.netChangeInCash.value)
    }
  })

  it('normalizes -0 to 0 for zero-valued cash flow outflows', () => {
    const zeroed = structuredClone(snapshot)
    const facts =
      zeroed.facts['us-gaap']
        ?.PaymentsRelatedToTaxWithholdingForShareBasedCompensation?.units?.USD
    const fy2026 = facts?.find((fact) => fact.end === '2026-09-26')

    if (!fy2026) {
      throw new Error('FY 2026 tax withholding fact missing.')
    }

    fy2026.val = 0

    const actual = parseAaplCompanyStatements(zeroed)
    const cashFlow2026 = actual.cashFlowStatement.years.find(
      (year) => year.fiscalYear === 2026,
    )

    expect(
      Object.is(cashFlow2026?.taxWithholdingPaymentsForEquityAwards.value, 0),
    ).toBe(true)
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

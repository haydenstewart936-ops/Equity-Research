import { describe, expect, it } from 'vitest'
import savedAaplCompanyFacts from './fixtures/aapl-statements-companyfacts.json'
import { secMultiCompanyStatementsSample } from './fixtures/sec-multi-company-statements-sample'
import {
  parseSecMultiCompanyBalanceSheet,
  parseSecMultiCompanyCashFlow,
  parseSecMultiCompanyValuationInputs,
} from './secMultiCompanyStatements'
import type { SecMultiCompanyFactsSnapshot } from '../types/secMultiCompany'

const snapshots =
  secMultiCompanyStatementsSample.companyFacts as Record<
    string,
    SecMultiCompanyFactsSnapshot
  >
const savedAaplSnapshot: SecMultiCompanyFactsSnapshot = savedAaplCompanyFacts

describe('multi-company SEC statement parsers', () => {
  it('adds separate Apple commercial paper and current term debt with sources', () => {
    const balance = parseSecMultiCompanyBalanceSheet(
      savedAaplSnapshot,
      'AAPL',
      '0000320193',
    )
    const fiscal2025 = balance.years.find(
      (year) => year.periodEnd === '2025-09-27',
    )

    expect(fiscal2025?.shortTermDebt).toMatchObject({
      value: 20_329_000_000,
      unit: 'USD',
      source: null,
      components: [
        {
          name: 'commercialPaper',
          value: 7_979_000_000,
          source: { tag: 'CommercialPaper' },
        },
        {
          name: 'longTermDebtCurrent',
          value: 12_350_000_000,
          source: { tag: 'LongTermDebtCurrent' },
        },
      ],
    })
    expect(fiscal2025?.longTermDebt.value).toBe(78_328_000_000)
  })

  it('uses DebtCurrent as a current debt and lease total instead of adding components', () => {
    const changed = structuredClone(savedAaplSnapshot)
    const concepts = changed.facts['us-gaap']
    const commercialPaperFact =
      concepts?.CommercialPaper?.units?.USD?.find(
        (fact) => fact.end === '2025-09-27',
      )
    if (!commercialPaperFact) {
      throw new Error('Apple commercial paper fixture missing.')
    }

    concepts!.DebtCurrent = {
      units: {
        USD: [
          {
            ...commercialPaperFact,
            val: 20_329_000_000,
            accn: '0000320193-26-999991',
            filed: '2026-11-04',
          },
        ],
      },
    }

    const balance = parseSecMultiCompanyBalanceSheet(
      changed,
      'AAPL',
      '0000320193',
    )
    const fiscal2025 = balance.years.find(
      (year) => year.periodEnd === '2025-09-27',
    )

    expect(fiscal2025?.shortTermDebt).toMatchObject({
      value: 20_329_000_000,
      components: [
        {
          name: 'debtCurrentIncludingLeases',
          value: 20_329_000_000,
          source: { tag: 'DebtCurrent' },
        },
      ],
    })
  })

  it('adds short-term borrowings to current maturities without counting commercial paper twice', () => {
    const changed = structuredClone(savedAaplSnapshot)
    const concepts = changed.facts['us-gaap']
    const commercialPaperFact =
      concepts?.CommercialPaper?.units?.USD?.find(
        (fact) => fact.end === '2025-09-27',
      )
    if (!commercialPaperFact) {
      throw new Error('Apple commercial paper fixture missing.')
    }

    concepts!.ShortTermBorrowings = {
      units: {
        USD: [
          {
            ...commercialPaperFact,
            accn: '0000320193-26-999993',
          },
        ],
      },
    }

    const balance = parseSecMultiCompanyBalanceSheet(
      changed,
      'AAPL',
      '0000320193',
    )
    const fiscal2025 = balance.years.find(
      (year) => year.periodEnd === '2025-09-27',
    )

    expect(fiscal2025?.shortTermDebt).toMatchObject({
      value: 20_329_000_000,
      components: [
        {
          name: 'shortTermBorrowings',
          value: 7_979_000_000,
          source: { tag: 'ShortTermBorrowings' },
        },
        {
          name: 'longTermDebtCurrent',
          value: 12_350_000_000,
          source: { tag: 'LongTermDebtCurrent' },
        },
      ],
    })
  })

  it('subtracts current maturities when LongTermDebt is the only noncurrent fallback', () => {
    const changed = structuredClone(savedAaplSnapshot)
    const concepts = changed.facts['us-gaap']
    const currentDebt =
      concepts?.LongTermDebtCurrent?.units?.USD?.find(
        (fact) => fact.end === '2025-09-27',
      )
    if (!currentDebt) throw new Error('Apple current term debt fixture missing.')

    const noncurrentFacts =
      concepts?.LongTermDebtNoncurrent?.units?.USD
    if (!noncurrentFacts) {
      throw new Error('Apple noncurrent debt fixture missing.')
    }
    concepts!.LongTermDebtNoncurrent!.units!.USD = noncurrentFacts.filter(
      (fact) => fact.end !== '2025-09-27',
    )
    concepts!.LongTermDebt = {
      units: {
        USD: [
          {
            ...currentDebt,
            val: 90_678_000_000,
            accn: '0000320193-26-999992',
            filed: '2026-11-04',
          },
        ],
      },
    }

    const balance = parseSecMultiCompanyBalanceSheet(
      changed,
      'AAPL',
      '0000320193',
    )
    const fiscal2025 = balance.years.find(
      (year) => year.periodEnd === '2025-09-27',
    )

    expect(fiscal2025?.longTermDebt).toMatchObject({
      value: 78_328_000_000,
      source: null,
      components: [
        {
          name: 'longTermDebtTotal',
          value: 90_678_000_000,
          source: { tag: 'LongTermDebt' },
        },
        {
          name: 'currentPortionDeduction',
          value: -12_350_000_000,
          source: { tag: 'LongTermDebtCurrent' },
        },
      ],
    })
    expect(fiscal2025?.shortTermDebt.value).toBe(20_329_000_000)
  })

  it('matches instant balance facts to annual income period ends, excluding other 10-K dates', () => {
    const changed = structuredClone(snapshots.MSFT)
    const assets = changed.facts['us-gaap']?.Assets?.units?.USD
    const assets2026 = assets?.find((fact) => fact.end === '2026-06-30')
    if (!assets || !assets2026) throw new Error('MSFT asset fixture missing.')

    assets.push({
      ...assets2026,
      start: '2026-04-01',
      val: 999_000_000_000,
      filed: '2026-08-01',
    })
    assets.push({
      ...assets2026,
      end: '2026-03-31',
      val: 999_000_000_000,
    })

    const balance = parseSecMultiCompanyBalanceSheet(
      changed,
      'MSFT',
      '0000789019',
    )
    const latest = balance.years.at(-1)

    expect(balance.years).toHaveLength(2)
    expect(balance.years.map((year) => year.periodEnd)).toEqual([
      '2025-06-30',
      '2026-06-30',
    ])
    expect(latest).toMatchObject({
      fiscalYear: 2026,
      periodEnd: '2026-06-30',
      totalAssets: {
        value: 600_000_000_000,
        unit: 'USD',
        source: { tag: 'Assets', periodEnd: '2026-06-30' },
      },
    })
    expect(latest?.totalAssets.source).not.toHaveProperty('periodStart')
  })

  it('uses only 330–400 day duration facts for cash flow', () => {
    const changed = structuredClone(snapshots.WMT)
    const operatingCash =
      changed.facts['us-gaap']
        ?.NetCashProvidedByUsedInOperatingActivities?.units?.USD
    const operatingCash2026 = operatingCash?.find(
      (fact) => fact.end === '2026-01-31',
    )
    if (!operatingCash || !operatingCash2026) {
      throw new Error('WMT operating cash flow fixture missing.')
    }

    operatingCash.push({
      ...operatingCash2026,
      start: '2025-11-01',
      val: 999_000_000_000,
      filed: '2026-08-01',
    })

    const cashFlow = parseSecMultiCompanyCashFlow(
      changed,
      'WMT',
      '0000104169',
    )
    expect(cashFlow.years.at(-1)?.operatingCashFlow.value).toBe(
      35_000_000_000,
    )
  })

  it('returns cash outflows as negative values and normalizes negative zero', () => {
    const changed = structuredClone(snapshots.WMT)
    const capex =
      changed.facts['us-gaap']
        ?.PaymentsToAcquirePropertyPlantAndEquipment?.units?.USD
    const capex2026 = capex?.find((fact) => fact.end === '2026-01-31')
    if (!capex2026) throw new Error('WMT capital expenditure fixture missing.')
    capex2026.val = 0

    const cashFlow = parseSecMultiCompanyCashFlow(
      changed,
      'WMT',
      '0000104169',
    )
    const latest = cashFlow.years.at(-1)

    expect(latest?.capitalExpenditures.value).toBe(0)
    expect(Object.is(latest?.capitalExpenditures.value, -0)).toBe(false)
    expect(latest?.dividendsPaid.value).toBe(-7_000_000_000)
    expect(latest?.shareRepurchases.value).toBe(-3_000_000_000)
    expect(latest?.netIncome.value).toBe(17_000_000_000)
  })

  it('lets a newer 10-K/A using alternate tags restate annual values', () => {
    const changed = structuredClone(snapshots.MSFT)
    const debtFact = changed.facts['us-gaap']?.LongTermDebtNoncurrent?.units?.USD?.find(
      (fact) => fact.end === '2026-06-30',
    )
    if (!debtFact) throw new Error('MSFT long-term debt fixture missing.')

    changed.facts['us-gaap']!.LongTermDebt = {
      units: {
        USD: [
          {
            ...debtFact,
            val: 54_000_000_000,
            accn: '0000789019-26-999991',
            form: '10-K/A',
            filed: '2026-08-01',
          },
        ],
      },
    }
    changed.facts['us-gaap']!.NetIncomeLossAvailableToCommonStockholdersBasic =
      {
        units: {
          USD: [
            {
              ...debtFact,
              start: '2025-07-01',
              val: 111_000_000_000,
              accn: '0000789019-26-999992',
              form: '10-K/A',
              filed: '2026-08-02',
            },
          ],
        },
      }

    const balance = parseSecMultiCompanyBalanceSheet(
      changed,
      'MSFT',
      '0000789019',
    )
    const cashFlow = parseSecMultiCompanyCashFlow(
      changed,
      'MSFT',
      '0000789019',
    )
    const balance2026 = balance.years.at(-1)
    const cashFlow2026 = cashFlow.years.at(-1)

    expect(balance2026?.longTermDebt).toMatchObject({
      value: 42_000_000_000,
      source: null,
      components: [
        {
          name: 'longTermDebtTotal',
          value: 54_000_000_000,
          source: { tag: 'LongTermDebt', form: '10-K/A', filed: '2026-08-01' },
        },
        {
          name: 'currentPortionDeduction',
          value: -12_000_000_000,
          source: { tag: 'LongTermDebtCurrent' },
        },
      ],
    })
    expect(cashFlow2026?.netIncome).toMatchObject({
      value: 111_000_000_000,
      source: {
        tag: 'NetIncomeLossAvailableToCommonStockholdersBasic',
        form: '10-K/A',
        filed: '2026-08-02',
      },
    })
  })

  it('keeps absent facts null and returns no more than five recent years', () => {
    const changed = structuredClone(snapshots.WMT)
    delete changed.facts['us-gaap']?.IntangibleAssetsNetExcludingGoodwill
    delete changed.facts['us-gaap']?.ShareBasedCompensation
    const assets =
      changed.facts['us-gaap']?.Assets?.units?.USD
    if (!assets) throw new Error('WMT assets fixture missing.')

    for (let year = 2021; year <= 2024; year += 1) {
      assets.push({
        end: `${year}-01-31`,
        val: year * 1_000_000,
        accn: `0000104169-${year}-000001`,
        form: '10-K',
        filed: `${year}-03-14`,
      })
    }
    const revenues =
      changed.facts['us-gaap']
        ?.RevenueFromContractWithCustomerExcludingAssessedTax?.units?.USD
    if (!revenues) throw new Error('WMT revenue fixture missing.')
    for (let year = 2022; year <= 2024; year += 1) {
      revenues.push({
        start: `${year - 1}-02-01`,
        end: `${year}-01-31`,
        val: year * 1_000_000_000,
        accn: `0000104169-${String(year).slice(-2)}-000001`,
        form: '10-K',
        filed: `${year}-03-14`,
      })
    }

    const balance = parseSecMultiCompanyBalanceSheet(
      changed,
      'WMT',
      '0000104169',
    )
    const cashFlow = parseSecMultiCompanyCashFlow(
      changed,
      'WMT',
      '0000104169',
    )

    expect(balance.years).toHaveLength(5)
    expect(balance.years[0]?.periodEnd).toBe('2022-01-31')
    expect(balance.years.at(-1)?.intangibleAssets).toEqual({
      value: null,
      unit: null,
      source: null,
    })
    expect(cashFlow.years.at(-1)?.shareBasedCompensation).toEqual({
      value: null,
      unit: null,
      source: null,
    })
  })

  it('preserves balance sheet and cash flow reconciliations for both companies', () => {
    for (const [ticker, cik] of [
      ['WMT', '0000104169'],
      ['MSFT', '0000789019'],
    ] as const) {
      const snapshot = snapshots[ticker]
      const balance = parseSecMultiCompanyBalanceSheet(snapshot, ticker, cik)
      const cashFlow = parseSecMultiCompanyCashFlow(snapshot, ticker, cik)

      for (const year of balance.years) {
        expect(year.totalAssets.value).toBe(
          (year.totalLiabilities.value ?? 0) +
            (year.totalShareholdersEquity.value ?? 0),
        )
      }
      const expectedFreeCashFlow = ticker === 'WMT'
        ? [19_000_000_000, 20_000_000_000]
        : [95_000_000_000, 110_000_000_000]
      for (const [index, year] of cashFlow.years.entries()) {
        expect(
          year.operatingCashFlow.value! + year.capitalExpenditures.value!,
        ).toBe(expectedFreeCashFlow[index])
        expect(
          year.operatingCashFlow.value! +
            year.investingCashFlow.value! +
            year.financingCashFlow.value!,
        ).toBe(year.netChangeInCash.value)
      }
    }
  })

  it('returns a latest-period DCF snapshot with share units and an explicit source', () => {
    const changedMicrosoft = structuredClone(snapshots.MSFT)
    changedMicrosoft.facts.dei = {
      EntityCommonStockSharesOutstanding: {
        units: {
          shares: [
            {
              end: '2026-06-30',
              val: 7_500_000_000,
              accn: '0000789019-26-999993',
              form: '10-K/A',
              filed: '2026-08-03',
            },
          ],
        },
      },
    }
    const microsoft = parseSecMultiCompanyValuationInputs(
      changedMicrosoft,
      'MSFT',
      '0000789019',
    )
    const walmart = parseSecMultiCompanyValuationInputs(
      snapshots.WMT,
      'WMT',
      '0000104169',
    )

    expect(microsoft).toMatchObject({
      fiscalYear: 2026,
      periodEnd: '2026-06-30',
      noncurrentMarketableSecurities: {
        value: 35_000_000_000,
        unit: 'USD',
        source: { tag: 'MarketableSecuritiesNoncurrent' },
      },
      incomeBeforeTaxes: {
        value: 125_000_000_000,
        unit: 'USD',
        source: {
          tag: 'IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest',
        },
      },
      incomeTaxExpense: {
        value: 15_000_000_000,
        unit: 'USD',
        source: { tag: 'IncomeTaxExpenseBenefit' },
      },
      revenue: { value: 300_000_000_000, unit: 'USD' },
      operatingCashFlow: { value: 140_000_000_000, unit: 'USD' },
      capitalExpenditures: { value: -30_000_000_000, unit: 'USD' },
      dilutedShares: {
        value: 7_400_000_000,
        unit: 'shares',
        source: { tag: 'WeightedAverageNumberOfDilutedSharesOutstanding' },
      },
      sharesOutstanding: {
        value: 7_500_000_000,
        unit: 'shares',
        source: { tag: 'dei:EntityCommonStockSharesOutstanding' },
      },
      industry: {
        sicCode: null,
        sicDescription: null,
        dcfEligibility: 'unknown',
      },
    })
    expect(walmart?.dilutedShares).toEqual({
      value: null,
      unit: null,
      source: null,
    })
    expect(walmart?.sharesOutstanding).toMatchObject({
      value: 7_900_000_000,
      unit: 'shares',
      source: { tag: 'dei:EntityCommonStockSharesOutstanding' },
    })
    expect(walmart?.sharesOutstanding.source).not.toHaveProperty('periodStart')
    expect(walmart?.noncurrentMarketableSecurities).toEqual({
      value: null,
      unit: null,
      source: null,
    })
  })

  it('keeps pretax and tax facts null when the annual duration facts are absent', () => {
    const changed = structuredClone(snapshots.MSFT)
    delete changed.facts['us-gaap']?.IncomeTaxExpenseBenefit
    delete changed.facts['us-gaap']
      ?.IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest

    const valuation = parseSecMultiCompanyValuationInputs(
      changed,
      'MSFT',
      '0000789019',
    )

    expect(valuation.incomeBeforeTaxes).toEqual({
      value: null,
      unit: null,
      source: null,
    })
    expect(valuation.incomeTaxExpense).toEqual({
      value: null,
      unit: null,
      source: null,
    })
  })

  it('keeps DCF dollar inputs on fiscal year-end when DEI shares use a later cover date', () => {
    const changedWalmart = structuredClone(snapshots.WMT)
    const entityShares =
      changedWalmart.facts.dei?.EntityCommonStockSharesOutstanding?.units
        ?.shares
    const latestEntityShares = entityShares?.find(
      (fact) => fact.end === '2026-01-31',
    )
    if (!latestEntityShares) throw new Error('WMT DEI share fixture missing.')
    latestEntityShares.end = '2026-02-27'

    const valuation = parseSecMultiCompanyValuationInputs(
      changedWalmart,
      'WMT',
      '0000104169',
    )

    expect(valuation).toMatchObject({
      fiscalYear: 2026,
      periodEnd: '2026-01-31',
      revenue: {
        value: 706_400_000_000,
        unit: 'USD',
        source: { periodEnd: '2026-01-31' },
      },
      operatingIncome: {
        value: 29_800_000_000,
        unit: 'USD',
        source: { periodEnd: '2026-01-31' },
      },
      netIncome: {
        value: 17_000_000_000,
        unit: 'USD',
        source: { periodEnd: '2026-01-31' },
      },
      operatingCashFlow: {
        value: 35_000_000_000,
        unit: 'USD',
        source: { periodEnd: '2026-01-31' },
      },
      capitalExpenditures: {
        value: -15_000_000_000,
        unit: 'USD',
        source: { periodEnd: '2026-01-31' },
      },
      depreciationAndAmortization: {
        value: 13_000_000_000,
        unit: 'USD',
        source: { periodEnd: '2026-01-31' },
      },
      cashAndCashEquivalents: {
        value: 10_500_000_000,
        unit: 'USD',
        source: { periodEnd: '2026-01-31' },
      },
      shortTermInvestments: {
        value: 2_500_000_000,
        unit: 'USD',
        source: { periodEnd: '2026-01-31' },
      },
      shortTermDebt: {
        value: 9_000_000_000,
        unit: 'USD',
        source: { periodEnd: '2026-01-31' },
      },
      longTermDebt: {
        value: 38_000_000_000,
        unit: 'USD',
        source: { periodEnd: '2026-01-31' },
      },
      dilutedShares: {
        value: null,
        unit: null,
        source: null,
      },
      sharesOutstanding: {
        value: 7_900_000_000,
        unit: 'shares',
        source: {
          tag: 'dei:EntityCommonStockSharesOutstanding',
          periodEnd: '2026-02-27',
        },
      },
    })
  })
})

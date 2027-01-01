import type {
  SecMultiCompanyFact,
  SecMultiCompanyFactsSnapshot,
} from '../../types/secMultiCompany'

interface AnnualPeriod {
  start: string
  end: string
  filed: string
  accessionNumber: string
}

const periods = {
  WMT: [
    {
      start: '2024-02-01',
      end: '2025-01-31',
      filed: '2025-03-14',
      accessionNumber: '0000104169-25-000021',
    },
    {
      start: '2025-02-01',
      end: '2026-01-31',
      filed: '2026-03-13',
      accessionNumber: '0000104169-26-000055',
    },
  ],
  MSFT: [
    {
      start: '2024-07-01',
      end: '2025-06-30',
      filed: '2025-07-30',
      accessionNumber: '0000789019-25-000010',
    },
    {
      start: '2025-07-01',
      end: '2026-06-30',
      filed: '2026-07-30',
      accessionNumber: '0000789019-26-000010',
    },
  ],
} satisfies Record<'WMT' | 'MSFT', AnnualPeriod[]>

type AnnualValues = Record<string, readonly (number | null)[]>

function companyFactsConcepts(
  companyPeriods: AnnualPeriod[],
  valuesByTag: AnnualValues,
  isInstant = false,
  unit = 'USD',
): Record<
  string,
  { units: Record<string, SecMultiCompanyFact[]> }
> {
  return Object.fromEntries(
    Object.entries(valuesByTag).map(([tag, values]) => [
      tag,
      {
        units: {
          [unit]: companyPeriods.flatMap((period, index) => {
            const value = values[index]
            if (value === null || value === undefined) return []
            return [
              {
                ...(isInstant ? {} : { start: period.start }),
                end: period.end,
                val: value,
                accn: period.accessionNumber,
                form: '10-K',
                filed: period.filed,
              },
            ]
          }),
        },
      },
    ]),
  )
}

const sampleValues = {
  WMT: {
    cik: 104169,
    entityName: 'Walmart Inc.',
    balanceSheet: {
      CashAndCashEquivalentsAtCarryingValue: [9_000_000_000, 10_500_000_000],
      ShortTermInvestments: [2_000_000_000, 2_500_000_000],
      MarketableSecuritiesNoncurrent: [null, null],
      AccountsReceivableNetCurrent: [8_200_000_000, 8_700_000_000],
      InventoryNet: [56_000_000_000, 60_000_000_000],
      AssetsCurrent: [79_000_000_000, 83_000_000_000],
      PropertyPlantAndEquipmentNet: [104_000_000_000, 110_000_000_000],
      Goodwill: [28_000_000_000, 29_000_000_000],
      IntangibleAssetsNetExcludingGoodwill: [7_000_000_000, 7_500_000_000],
      Assets: [260_000_000_000, 270_000_000_000],
      AccountsPayableCurrent: [56_000_000_000, 60_000_000_000],
      ShortTermBorrowings: [8_000_000_000, 9_000_000_000],
      LiabilitiesCurrent: [94_000_000_000, 98_000_000_000],
      LongTermDebtNoncurrent: [40_000_000_000, 38_000_000_000],
      Liabilities: [165_000_000_000, 170_000_000_000],
      StockholdersEquity: [95_000_000_000, 100_000_000_000],
    },
    cashFlow: {
      RevenueFromContractWithCustomerExcludingAssessedTax: [
        674_500_000_000,
        706_400_000_000,
      ],
      OperatingIncomeLoss: [28_000_000_000, 29_800_000_000],
      NetIncomeLoss: [16_000_000_000, 17_000_000_000],
      DepreciationDepletionAndAmortization: [
        12_000_000_000,
        13_000_000_000,
      ],
      ShareBasedCompensation: [1_200_000_000, 1_300_000_000],
      NetCashProvidedByUsedInOperatingActivities: [
        31_000_000_000,
        35_000_000_000,
      ],
      PaymentsToAcquirePropertyPlantAndEquipment: [
        12_000_000_000,
        15_000_000_000,
      ],
      NetCashProvidedByUsedInInvestingActivities: [
        -13_000_000_000,
        -17_000_000_000,
      ],
      PaymentsOfDividends: [6_000_000_000, 7_000_000_000],
      PaymentsForRepurchaseOfCommonStock: [
        2_000_000_000,
        3_000_000_000,
      ],
      NetCashProvidedByUsedInFinancingActivities: [
        -16_000_000_000,
        -18_000_000_000,
      ],
      CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalentsPeriodIncreaseDecreaseIncludingExchangeRateEffect:
        [2_000_000_000, 0],
    },
    incomeStatement: {
        IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest:
          [20_000_000_000, 22_000_000_000],
        IncomeTaxExpenseBenefit: [4_000_000_000, 5_000_000_000],
    },
    deiShares: [8_000_000_000, 7_900_000_000],
  },
  MSFT: {
    cik: 789019,
    entityName: 'Microsoft Corporation',
    balanceSheet: {
      CashAndCashEquivalentsAtCarryingValue: [70_000_000_000, 80_000_000_000],
      ShortTermInvestments: [20_000_000_000, 25_000_000_000],
      MarketableSecuritiesNoncurrent: [30_000_000_000, 35_000_000_000],
      AccountsReceivableNetCurrent: [45_000_000_000, 55_000_000_000],
      InventoryNet: [2_000_000_000, 2_000_000_000],
      AssetsCurrent: [200_000_000_000, 225_000_000_000],
      PropertyPlantAndEquipmentNet: [100_000_000_000, 110_000_000_000],
      Goodwill: [80_000_000_000, 85_000_000_000],
      IntangibleAssetsNetExcludingGoodwill: [20_000_000_000, 25_000_000_000],
      Assets: [500_000_000_000, 600_000_000_000],
      AccountsPayableCurrent: [20_000_000_000, 22_000_000_000],
      LongTermDebtCurrent: [10_000_000_000, 12_000_000_000],
      LiabilitiesCurrent: [90_000_000_000, 100_000_000_000],
      LongTermDebtNoncurrent: [60_000_000_000, 55_000_000_000],
      Liabilities: [200_000_000_000, 250_000_000_000],
      StockholdersEquity: [300_000_000_000, 350_000_000_000],
    },
    cashFlow: {
      RevenueFromContractWithCustomerExcludingAssessedTax: [
        280_000_000_000,
        300_000_000_000,
      ],
      OperatingIncomeLoss: [120_000_000_000, 130_000_000_000],
      NetIncomeLoss: [100_000_000_000, 110_000_000_000],
      DepreciationDepletionAndAmortization: [
        20_000_000_000,
        23_000_000_000,
      ],
      ShareBasedCompensation: [8_000_000_000, 9_000_000_000],
      NetCashProvidedByUsedInOperatingActivities: [
        120_000_000_000,
        140_000_000_000,
      ],
      PaymentsToAcquirePropertyPlantAndEquipment: [
        25_000_000_000,
        30_000_000_000,
      ],
      NetCashProvidedByUsedInInvestingActivities: [
        -40_000_000_000,
        -50_000_000_000,
      ],
      PaymentsOfDividends: [20_000_000_000, 22_000_000_000],
      PaymentsForRepurchaseOfCommonStock: [
        30_000_000_000,
        35_000_000_000,
      ],
      NetCashProvidedByUsedInFinancingActivities: [
        -70_000_000_000,
        -80_000_000_000,
      ],
      CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalentsPeriodIncreaseDecreaseIncludingExchangeRateEffect:
        [10_000_000_000, 10_000_000_000],
    },
    incomeStatement: {
        IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest:
          [115_000_000_000, 125_000_000_000],
        IncomeTaxExpenseBenefit: [15_000_000_000, 15_000_000_000],
    },
    dilutedShares: [7_600_000_000, 7_400_000_000],
  },
} as const

function makeCompanySnapshot(
  ticker: keyof typeof sampleValues,
): SecMultiCompanyFactsSnapshot {
  const sample = sampleValues[ticker]
  const companyPeriods = periods[ticker]
  const usGaap = {
    ...companyFactsConcepts(companyPeriods, sample.balanceSheet, true),
    ...companyFactsConcepts(companyPeriods, sample.cashFlow),
    ...companyFactsConcepts(companyPeriods, sample.incomeStatement),
    ...('dilutedShares' in sample
      ? companyFactsConcepts(
          companyPeriods,
          {
            WeightedAverageNumberOfDilutedSharesOutstanding:
              sample.dilutedShares,
          },
          false,
          'shares',
        )
      : {}),
  }
  const dei =
    'deiShares' in sample
      ? companyFactsConcepts(
          companyPeriods,
          { EntityCommonStockSharesOutstanding: sample.deiShares },
          true,
          'shares',
        )
      : undefined

  return {
    cik: sample.cik,
    entityName: sample.entityName,
    facts: { 'us-gaap': usGaap, ...(dei ? { dei } : {}) },
  }
}

export const secMultiCompanyStatementsSample = {
  companyTickers: {
    '0': { cik_str: 104169, ticker: 'WMT', title: 'Walmart Inc.' },
    '1': { cik_str: 789019, ticker: 'MSFT', title: 'Microsoft Corporation' },
  },
  companyFacts: {
    WMT: makeCompanySnapshot('WMT'),
    MSFT: makeCompanySnapshot('MSFT'),
  },
}

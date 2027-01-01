import type {
  SecAnnualBalanceSheet,
  SecAnnualCashFlowStatement,
  SecAaplBalanceSheetResponse,
  SecAaplCashFlowStatementResponse,
  SecBalanceSheetSource,
  SecBalanceSheetValue,
  SecCashFlowStatementSource,
  SecCashFlowStatementValue,
} from '../types/sec'
import {
  APPLE_CIK,
  SEC_COMPANY_FACTS_URL,
  SecRateLimitError,
  type SecCompanyFact,
  type SecCompanyFactsSnapshot,
} from './secCompanyFacts.js'

const ANNUAL_MIN_DURATION_DAYS = 330
const ANNUAL_MAX_DURATION_DAYS = 400
const RESPONSE_CACHE_TTL_MS = 6 * 60 * 60 * 1000
const MIN_UPSTREAM_INTERVAL_MS = 1000
const DEFAULT_RETRY_AFTER_SECONDS = 5

type BalanceSheetMetric = Exclude<
  keyof SecAnnualBalanceSheet,
  'fiscalYear' | 'periodEnd'
>

type CashFlowMetric = Exclude<
  keyof SecAnnualCashFlowStatement,
  'fiscalYear' | 'periodEnd'
>

interface FactCandidate {
  tag: string
  tagOrder: number
  fact: SecCompanyFact
}

interface CashFlowMetricSpec {
  tags: readonly string[]
  multiplier: 1 | -1
}

interface CompanyFactsWithAppleExtensions extends SecCompanyFactsSnapshot {
  facts: SecCompanyFactsSnapshot['facts'] & {
    aapl?: Record<
      string,
      { units?: Record<string, SecCompanyFact[] | undefined> } | undefined
    >
  }
}

type CompanyFactsNamespace = 'us-gaap' | 'aapl'

const BALANCE_SHEET_TAGS: Record<BalanceSheetMetric, readonly string[]> = {
  cashAndCashEquivalents: ['CashAndCashEquivalentsAtCarryingValue'],
  currentMarketableSecurities: ['MarketableSecuritiesCurrent'],
  accountsReceivable: ['AccountsReceivableNetCurrent'],
  vendorNontradeReceivables: ['NontradeReceivablesCurrent'],
  inventory: ['InventoryNet'],
  otherCurrentAssets: ['OtherAssetsCurrent'],
  totalCurrentAssets: ['AssetsCurrent'],
  noncurrentMarketableSecurities: ['MarketableSecuritiesNoncurrent'],
  propertyPlantAndEquipment: ['PropertyPlantAndEquipmentNet'],
  noncurrentIntangibleAssets: [
    'IntangibleAssetExcludingGoodwillAfterAccumulatedAmortizationNoncurrent',
  ],
  otherNoncurrentAssets: ['OtherAssetsNoncurrent'],
  totalNoncurrentAssets: ['AssetsNoncurrent'],
  totalAssets: ['Assets'],
  accountsPayable: ['AccountsPayableCurrent'],
  otherCurrentLiabilities: [
    'OtherLiabilitiesCurrent',
    'OtherAccruedLiabilitiesCurrent',
  ],
  deferredRevenue: ['ContractWithCustomerLiabilityCurrent'],
  commercialPaper: ['CommercialPaper'],
  currentTermDebt: ['LongTermDebtCurrent'],
  totalCurrentLiabilities: ['LiabilitiesCurrent'],
  noncurrentTermDebt: ['LongTermDebtNoncurrent'],
  otherNoncurrentLiabilities: ['OtherLiabilitiesNoncurrent'],
  totalNoncurrentLiabilities: ['LiabilitiesNoncurrent'],
  totalLiabilities: ['Liabilities'],
  commonStockAndAdditionalPaidInCapital: [
    'CommonStocksIncludingAdditionalPaidInCapital',
    'CommonStockIncludingAdditionalPaidInCapital',
  ],
  retainedEarnings: [
    'RetainedEarningsAccumulatedDeficit',
    'RetainedEarnings',
  ],
  accumulatedOtherComprehensiveIncomeLoss: [
    'AccumulatedOtherComprehensiveIncomeLossNetOfTax',
  ],
  totalShareholdersEquity: ['StockholdersEquity'],
  totalLiabilitiesAndStockholdersEquity: ['LiabilitiesAndStockholdersEquity'],
}

const CASH_FLOW_METRICS: Record<CashFlowMetric, CashFlowMetricSpec> = {
  netIncome: { tags: ['NetIncomeLoss'], multiplier: 1 },
  depreciationAndAmortization: {
    tags: ['DepreciationDepletionAndAmortization'],
    multiplier: 1,
  },
  shareBasedCompensation: { tags: ['ShareBasedCompensation'], multiplier: 1 },
  otherNoncashAdjustments: {
    tags: ['OtherNoncashIncomeExpense'],
    multiplier: -1,
  },
  accountsReceivableChange: {
    tags: ['IncreaseDecreaseInAccountsReceivable'],
    multiplier: -1,
  },
  vendorNontradeReceivablesChange: {
    tags: ['IncreaseDecreaseInOtherReceivables'],
    multiplier: -1,
  },
  inventoryChange: { tags: ['IncreaseDecreaseInInventories'], multiplier: -1 },
  otherOperatingAssetsChange: {
    tags: ['IncreaseDecreaseInOtherOperatingAssets'],
    multiplier: -1,
  },
  accountsPayableChange: {
    tags: ['IncreaseDecreaseInAccountsPayable'],
    multiplier: 1,
  },
  otherOperatingLiabilitiesChange: {
    tags: ['IncreaseDecreaseInOtherOperatingLiabilities'],
    multiplier: 1,
  },
  netCashFromOperatingActivities: {
    tags: ['NetCashProvidedByUsedInOperatingActivities'],
    multiplier: 1,
  },
  marketableSecuritiesPurchases: {
    tags: ['PaymentsToAcquireAvailableForSaleSecuritiesDebt'],
    multiplier: -1,
  },
  marketableSecuritiesMaturities: {
    tags: ['ProceedsFromMaturitiesPrepaymentsAndCallsOfAvailableForSaleSecurities'],
    multiplier: 1,
  },
  marketableSecuritiesSales: {
    tags: ['ProceedsFromSaleOfAvailableForSaleSecuritiesDebt'],
    multiplier: 1,
  },
  propertyPlantAndEquipmentPurchases: {
    tags: ['PaymentsToAcquirePropertyPlantAndEquipment'],
    multiplier: -1,
  },
  otherInvestingActivities: {
    tags: ['PaymentsForProceedsFromOtherInvestingActivities'],
    multiplier: -1,
  },
  netCashFromInvestingActivities: {
    tags: ['NetCashProvidedByUsedInInvestingActivities'],
    multiplier: 1,
  },
  taxWithholdingPaymentsForEquityAwards: {
    tags: ['PaymentsRelatedToTaxWithholdingForShareBasedCompensation'],
    multiplier: -1,
  },
  dividendsPaid: { tags: ['PaymentsOfDividends'], multiplier: -1 },
  shareRepurchases: {
    tags: ['PaymentsForRepurchaseOfCommonStock'],
    multiplier: -1,
  },
  proceedsFromLongTermDebt: {
    tags: ['ProceedsFromIssuanceOfLongTermDebt'],
    multiplier: 1,
  },
  repaymentsOfLongTermDebt: {
    tags: ['RepaymentsOfLongTermDebt'],
    multiplier: -1,
  },
  shortTermDebtNetChangeMoreThanThreeMonths: {
    tags: ['ProceedsFromRepaymentsOfShortTermDebtMaturingInMoreThanThreeMonths'],
    multiplier: 1,
  },
  shortTermDebtNetChangeThreeMonthsOrLess: {
    tags: ['ProceedsFromRepaymentsOfShortTermDebtMaturingInThreeMonthsOrLess'],
    multiplier: 1,
  },
  otherFinancingActivities: {
    tags: ['ProceedsFromPaymentsForOtherFinancingActivities'],
    multiplier: 1,
  },
  netCashFromFinancingActivities: {
    tags: ['NetCashProvidedByUsedInFinancingActivities'],
    multiplier: 1,
  },
  netChangeInCash: {
    tags: [
      'CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalentsPeriodIncreaseDecreaseIncludingExchangeRateEffect',
    ],
    multiplier: 1,
  },
}

function isAnnualForm(fact: SecCompanyFact): boolean {
  return fact.form === '10-K' || fact.form === '10-K/A'
}

function hasValidFactMetadata(fact: SecCompanyFact): boolean {
  return Boolean(
    isAnnualForm(fact) &&
      fact.end &&
      fact.filed &&
      fact.accn &&
      Number.isFinite(fact.val),
  )
}

function isInstantAnnualFact(fact: SecCompanyFact): boolean {
  return hasValidFactMetadata(fact) && fact.start === undefined
}

function isAnnualDurationFact(fact: SecCompanyFact): boolean {
  if (!hasValidFactMetadata(fact) || !fact.start) return false

  const durationDays =
    (Date.parse(fact.end) - Date.parse(fact.start)) / (24 * 60 * 60 * 1000)

  return (
    Number.isFinite(durationDays) &&
    durationDays >= ANNUAL_MIN_DURATION_DAYS &&
    durationDays <= ANNUAL_MAX_DURATION_DAYS
  )
}

function candidatesForMetric(
  snapshot: SecCompanyFactsSnapshot,
  tags: readonly string[],
  isEligible: (fact: SecCompanyFact) => boolean,
  namespace: CompanyFactsNamespace = 'us-gaap',
): FactCandidate[] {
  const concepts =
    namespace === 'us-gaap'
      ? snapshot.facts['us-gaap']
      : (snapshot as CompanyFactsWithAppleExtensions).facts.aapl
  if (!concepts) return []

  return tags.flatMap((tag, tagOrder) => {
    const facts = concepts[tag]?.units?.USD ?? []

    return facts
      .filter(isEligible)
      .map((fact) => ({
        tag: namespace === 'us-gaap' ? tag : `${namespace}:${tag}`,
        tagOrder,
        fact,
      }))
  })
}

function latestFiledCandidate(
  candidates: FactCandidate[],
  periodEnd: string,
): FactCandidate | undefined {
  return candidates
    .filter((candidate) => candidate.fact.end === periodEnd)
    .sort(
      (left, right) =>
        right.fact.filed.localeCompare(left.fact.filed) ||
        right.fact.accn.localeCompare(left.fact.accn) ||
        left.tagOrder - right.tagOrder,
    )[0]
}

function recentPeriodEnds(
  candidatesByMetric: Record<string, FactCandidate[]>,
): string[] {
  return [
    ...new Set(
      Object.values(candidatesByMetric)
        .flat()
        .map((candidate) => candidate.fact.end),
    ),
  ]
    .sort((left, right) => right.localeCompare(left))
    .slice(0, 5)
    .reverse()
}

function filingUrl(accessionNumber: string): string {
  const accessionDirectory = accessionNumber.replaceAll('-', '')
  const cikDirectory = APPLE_CIK.replace(/^0+/, '')
  return `https://www.sec.gov/Archives/edgar/data/${cikDirectory}/${accessionDirectory}/${accessionNumber}-index.html`
}

function balanceSheetValueForPeriod(
  candidates: FactCandidate[],
  periodEnd: string,
): SecBalanceSheetValue {
  const candidate = latestFiledCandidate(candidates, periodEnd)

  if (!candidate) return { value: null, unit: null, source: null }

  const source: SecBalanceSheetSource = {
    tag: candidate.tag,
    form: candidate.fact.form as '10-K' | '10-K/A',
    accessionNumber: candidate.fact.accn,
    filed: candidate.fact.filed,
    filingUrl: filingUrl(candidate.fact.accn),
    periodEnd: candidate.fact.end,
  }

  return { value: candidate.fact.val, unit: 'USD', source }
}

function noncurrentIntangibleValueForPeriod(
  candidates: Record<BalanceSheetMetric, FactCandidate[]>,
  periodEnd: string,
): SecBalanceSheetValue {
  const reportedValue = balanceSheetValueForPeriod(
    candidates.noncurrentIntangibleAssets,
    periodEnd,
  )
  if (reportedValue.value !== null) return reportedValue

  const totalNoncurrentAssets = balanceSheetValueForPeriod(
    candidates.totalNoncurrentAssets,
    periodEnd,
  ).value
  const marketableSecurities = balanceSheetValueForPeriod(
    candidates.noncurrentMarketableSecurities,
    periodEnd,
  ).value
  const propertyPlantAndEquipment = balanceSheetValueForPeriod(
    candidates.propertyPlantAndEquipment,
    periodEnd,
  ).value
  const otherNoncurrentAssets = balanceSheetValueForPeriod(
    candidates.otherNoncurrentAssets,
    periodEnd,
  ).value

  if (
    totalNoncurrentAssets === null ||
    marketableSecurities === null ||
    propertyPlantAndEquipment === null ||
    otherNoncurrentAssets === null
  ) {
    return { value: null, unit: null, source: null }
  }

  const residual =
    totalNoncurrentAssets -
    marketableSecurities -
    propertyPlantAndEquipment -
    otherNoncurrentAssets

  if (residual <= 0) return { value: null, unit: null, source: null }

  return { value: residual, unit: 'USD', source: null }
}

function cashFlowValueForPeriod(
  candidates: FactCandidate[],
  multiplier: 1 | -1,
  periodEnd: string,
): SecCashFlowStatementValue {
  const candidate = latestFiledCandidate(candidates, periodEnd)

  if (!candidate) return { value: null, unit: null, source: null }

  const source: SecCashFlowStatementSource = {
    tag: candidate.tag,
    form: candidate.fact.form as '10-K' | '10-K/A',
    accessionNumber: candidate.fact.accn,
    filed: candidate.fact.filed,
    filingUrl: filingUrl(candidate.fact.accn),
    period: {
      start: candidate.fact.start as string,
      end: candidate.fact.end,
    },
  }

  const value = candidate.fact.val * multiplier
  return { value: value === 0 ? 0 : value, unit: 'USD', source }
}

export interface SecAaplCompanyStatements {
  balanceSheet: SecAaplBalanceSheetResponse
  cashFlowStatement: SecAaplCashFlowStatementResponse
}

export function parseAaplCompanyStatements(
  snapshot: SecCompanyFactsSnapshot,
): SecAaplCompanyStatements {
  if (snapshot.cik !== Number(APPLE_CIK)) {
    throw new Error('SEC Company Facts response did not match Apple’s CIK.')
  }

  const balanceCandidates = Object.fromEntries(
    Object.entries(BALANCE_SHEET_TAGS).map(([metric, tags]) => [
      metric,
      candidatesForMetric(
        snapshot,
        tags,
        isInstantAnnualFact,
        metric === 'noncurrentIntangibleAssets' ? 'aapl' : 'us-gaap',
      ),
    ]),
  ) as Record<BalanceSheetMetric, FactCandidate[]>
  const cashFlowCandidates = Object.fromEntries(
    Object.entries(CASH_FLOW_METRICS).map(([metric, spec]) => [
      metric,
      candidatesForMetric(snapshot, spec.tags, isAnnualDurationFact),
    ]),
  ) as Record<CashFlowMetric, FactCandidate[]>

  const balancePeriodEnds = recentPeriodEnds(balanceCandidates)
  const cashFlowPeriodEnds = recentPeriodEnds(cashFlowCandidates)

  const balanceSheetYears: SecAnnualBalanceSheet[] = balancePeriodEnds.map(
    (periodEnd) => ({
      fiscalYear: Number(periodEnd.slice(0, 4)),
      periodEnd,
      cashAndCashEquivalents: balanceSheetValueForPeriod(
        balanceCandidates.cashAndCashEquivalents,
        periodEnd,
      ),
      currentMarketableSecurities: balanceSheetValueForPeriod(
        balanceCandidates.currentMarketableSecurities,
        periodEnd,
      ),
      accountsReceivable: balanceSheetValueForPeriod(
        balanceCandidates.accountsReceivable,
        periodEnd,
      ),
      vendorNontradeReceivables: balanceSheetValueForPeriod(
        balanceCandidates.vendorNontradeReceivables,
        periodEnd,
      ),
      inventory: balanceSheetValueForPeriod(
        balanceCandidates.inventory,
        periodEnd,
      ),
      otherCurrentAssets: balanceSheetValueForPeriod(
        balanceCandidates.otherCurrentAssets,
        periodEnd,
      ),
      totalCurrentAssets: balanceSheetValueForPeriod(
        balanceCandidates.totalCurrentAssets,
        periodEnd,
      ),
      noncurrentMarketableSecurities: balanceSheetValueForPeriod(
        balanceCandidates.noncurrentMarketableSecurities,
        periodEnd,
      ),
      propertyPlantAndEquipment: balanceSheetValueForPeriod(
        balanceCandidates.propertyPlantAndEquipment,
        periodEnd,
      ),
      noncurrentIntangibleAssets: noncurrentIntangibleValueForPeriod(
        balanceCandidates,
        periodEnd,
      ),
      otherNoncurrentAssets: balanceSheetValueForPeriod(
        balanceCandidates.otherNoncurrentAssets,
        periodEnd,
      ),
      totalNoncurrentAssets: balanceSheetValueForPeriod(
        balanceCandidates.totalNoncurrentAssets,
        periodEnd,
      ),
      totalAssets: balanceSheetValueForPeriod(
        balanceCandidates.totalAssets,
        periodEnd,
      ),
      accountsPayable: balanceSheetValueForPeriod(
        balanceCandidates.accountsPayable,
        periodEnd,
      ),
      otherCurrentLiabilities: balanceSheetValueForPeriod(
        balanceCandidates.otherCurrentLiabilities,
        periodEnd,
      ),
      deferredRevenue: balanceSheetValueForPeriod(
        balanceCandidates.deferredRevenue,
        periodEnd,
      ),
      commercialPaper: balanceSheetValueForPeriod(
        balanceCandidates.commercialPaper,
        periodEnd,
      ),
      currentTermDebt: balanceSheetValueForPeriod(
        balanceCandidates.currentTermDebt,
        periodEnd,
      ),
      totalCurrentLiabilities: balanceSheetValueForPeriod(
        balanceCandidates.totalCurrentLiabilities,
        periodEnd,
      ),
      noncurrentTermDebt: balanceSheetValueForPeriod(
        balanceCandidates.noncurrentTermDebt,
        periodEnd,
      ),
      otherNoncurrentLiabilities: balanceSheetValueForPeriod(
        balanceCandidates.otherNoncurrentLiabilities,
        periodEnd,
      ),
      totalNoncurrentLiabilities: balanceSheetValueForPeriod(
        balanceCandidates.totalNoncurrentLiabilities,
        periodEnd,
      ),
      totalLiabilities: balanceSheetValueForPeriod(
        balanceCandidates.totalLiabilities,
        periodEnd,
      ),
      commonStockAndAdditionalPaidInCapital: balanceSheetValueForPeriod(
        balanceCandidates.commonStockAndAdditionalPaidInCapital,
        periodEnd,
      ),
      retainedEarnings: balanceSheetValueForPeriod(
        balanceCandidates.retainedEarnings,
        periodEnd,
      ),
      accumulatedOtherComprehensiveIncomeLoss: balanceSheetValueForPeriod(
        balanceCandidates.accumulatedOtherComprehensiveIncomeLoss,
        periodEnd,
      ),
      totalShareholdersEquity: balanceSheetValueForPeriod(
        balanceCandidates.totalShareholdersEquity,
        periodEnd,
      ),
      totalLiabilitiesAndStockholdersEquity: balanceSheetValueForPeriod(
        balanceCandidates.totalLiabilitiesAndStockholdersEquity,
        periodEnd,
      ),
    }),
  )

  const cashFlowYears: SecAnnualCashFlowStatement[] = cashFlowPeriodEnds.map(
    (periodEnd) => ({
      fiscalYear: Number(periodEnd.slice(0, 4)),
      periodEnd,
      netIncome: cashFlowValueForPeriod(
        cashFlowCandidates.netIncome,
        CASH_FLOW_METRICS.netIncome.multiplier,
        periodEnd,
      ),
      depreciationAndAmortization: cashFlowValueForPeriod(
        cashFlowCandidates.depreciationAndAmortization,
        CASH_FLOW_METRICS.depreciationAndAmortization.multiplier,
        periodEnd,
      ),
      shareBasedCompensation: cashFlowValueForPeriod(
        cashFlowCandidates.shareBasedCompensation,
        CASH_FLOW_METRICS.shareBasedCompensation.multiplier,
        periodEnd,
      ),
      otherNoncashAdjustments: cashFlowValueForPeriod(
        cashFlowCandidates.otherNoncashAdjustments,
        CASH_FLOW_METRICS.otherNoncashAdjustments.multiplier,
        periodEnd,
      ),
      accountsReceivableChange: cashFlowValueForPeriod(
        cashFlowCandidates.accountsReceivableChange,
        CASH_FLOW_METRICS.accountsReceivableChange.multiplier,
        periodEnd,
      ),
      vendorNontradeReceivablesChange: cashFlowValueForPeriod(
        cashFlowCandidates.vendorNontradeReceivablesChange,
        CASH_FLOW_METRICS.vendorNontradeReceivablesChange.multiplier,
        periodEnd,
      ),
      inventoryChange: cashFlowValueForPeriod(
        cashFlowCandidates.inventoryChange,
        CASH_FLOW_METRICS.inventoryChange.multiplier,
        periodEnd,
      ),
      otherOperatingAssetsChange: cashFlowValueForPeriod(
        cashFlowCandidates.otherOperatingAssetsChange,
        CASH_FLOW_METRICS.otherOperatingAssetsChange.multiplier,
        periodEnd,
      ),
      accountsPayableChange: cashFlowValueForPeriod(
        cashFlowCandidates.accountsPayableChange,
        CASH_FLOW_METRICS.accountsPayableChange.multiplier,
        periodEnd,
      ),
      otherOperatingLiabilitiesChange: cashFlowValueForPeriod(
        cashFlowCandidates.otherOperatingLiabilitiesChange,
        CASH_FLOW_METRICS.otherOperatingLiabilitiesChange.multiplier,
        periodEnd,
      ),
      netCashFromOperatingActivities: cashFlowValueForPeriod(
        cashFlowCandidates.netCashFromOperatingActivities,
        CASH_FLOW_METRICS.netCashFromOperatingActivities.multiplier,
        periodEnd,
      ),
      marketableSecuritiesPurchases: cashFlowValueForPeriod(
        cashFlowCandidates.marketableSecuritiesPurchases,
        CASH_FLOW_METRICS.marketableSecuritiesPurchases.multiplier,
        periodEnd,
      ),
      marketableSecuritiesMaturities: cashFlowValueForPeriod(
        cashFlowCandidates.marketableSecuritiesMaturities,
        CASH_FLOW_METRICS.marketableSecuritiesMaturities.multiplier,
        periodEnd,
      ),
      marketableSecuritiesSales: cashFlowValueForPeriod(
        cashFlowCandidates.marketableSecuritiesSales,
        CASH_FLOW_METRICS.marketableSecuritiesSales.multiplier,
        periodEnd,
      ),
      propertyPlantAndEquipmentPurchases: cashFlowValueForPeriod(
        cashFlowCandidates.propertyPlantAndEquipmentPurchases,
        CASH_FLOW_METRICS.propertyPlantAndEquipmentPurchases.multiplier,
        periodEnd,
      ),
      otherInvestingActivities: cashFlowValueForPeriod(
        cashFlowCandidates.otherInvestingActivities,
        CASH_FLOW_METRICS.otherInvestingActivities.multiplier,
        periodEnd,
      ),
      netCashFromInvestingActivities: cashFlowValueForPeriod(
        cashFlowCandidates.netCashFromInvestingActivities,
        CASH_FLOW_METRICS.netCashFromInvestingActivities.multiplier,
        periodEnd,
      ),
      taxWithholdingPaymentsForEquityAwards: cashFlowValueForPeriod(
        cashFlowCandidates.taxWithholdingPaymentsForEquityAwards,
        CASH_FLOW_METRICS.taxWithholdingPaymentsForEquityAwards.multiplier,
        periodEnd,
      ),
      dividendsPaid: cashFlowValueForPeriod(
        cashFlowCandidates.dividendsPaid,
        CASH_FLOW_METRICS.dividendsPaid.multiplier,
        periodEnd,
      ),
      shareRepurchases: cashFlowValueForPeriod(
        cashFlowCandidates.shareRepurchases,
        CASH_FLOW_METRICS.shareRepurchases.multiplier,
        periodEnd,
      ),
      proceedsFromLongTermDebt: cashFlowValueForPeriod(
        cashFlowCandidates.proceedsFromLongTermDebt,
        CASH_FLOW_METRICS.proceedsFromLongTermDebt.multiplier,
        periodEnd,
      ),
      repaymentsOfLongTermDebt: cashFlowValueForPeriod(
        cashFlowCandidates.repaymentsOfLongTermDebt,
        CASH_FLOW_METRICS.repaymentsOfLongTermDebt.multiplier,
        periodEnd,
      ),
      shortTermDebtNetChangeMoreThanThreeMonths: cashFlowValueForPeriod(
        cashFlowCandidates.shortTermDebtNetChangeMoreThanThreeMonths,
        CASH_FLOW_METRICS.shortTermDebtNetChangeMoreThanThreeMonths.multiplier,
        periodEnd,
      ),
      shortTermDebtNetChangeThreeMonthsOrLess: cashFlowValueForPeriod(
        cashFlowCandidates.shortTermDebtNetChangeThreeMonthsOrLess,
        CASH_FLOW_METRICS.shortTermDebtNetChangeThreeMonthsOrLess.multiplier,
        periodEnd,
      ),
      otherFinancingActivities: cashFlowValueForPeriod(
        cashFlowCandidates.otherFinancingActivities,
        CASH_FLOW_METRICS.otherFinancingActivities.multiplier,
        periodEnd,
      ),
      netCashFromFinancingActivities: cashFlowValueForPeriod(
        cashFlowCandidates.netCashFromFinancingActivities,
        CASH_FLOW_METRICS.netCashFromFinancingActivities.multiplier,
        periodEnd,
      ),
      netChangeInCash: cashFlowValueForPeriod(
        cashFlowCandidates.netChangeInCash,
        CASH_FLOW_METRICS.netChangeInCash.multiplier,
        periodEnd,
      ),
    }),
  )

  return {
    balanceSheet: {
      ticker: 'AAPL',
      cik: APPLE_CIK,
      companyName: snapshot.entityName,
      years: balanceSheetYears,
    },
    cashFlowStatement: {
      ticker: 'AAPL',
      cik: APPLE_CIK,
      companyName: snapshot.entityName,
      years: cashFlowYears,
    },
  }
}

interface CachedLoaderOptions {
  fetchImpl?: typeof fetch
  now?: () => number
  sleep?: (milliseconds: number) => Promise<void>
}

function retryAfterSeconds(header: string | null, now: number): number {
  if (!header) return DEFAULT_RETRY_AFTER_SECONDS

  const seconds = Number(header)
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds)

  const retryDate = Date.parse(header)
  if (Number.isFinite(retryDate)) {
    return Math.max(0, Math.ceil((retryDate - now) / 1000))
  }

  return DEFAULT_RETRY_AFTER_SECONDS
}

export function createCachedAaplCompanyStatementsLoader(
  options: CachedLoaderOptions = {},
): (userAgent: string) => Promise<SecAaplCompanyStatements> {
  const fetchImpl = options.fetchImpl ?? fetch
  const now = options.now ?? Date.now
  const sleep =
    options.sleep ??
    ((milliseconds: number) =>
      new Promise<void>((resolve) => setTimeout(resolve, milliseconds)))

  let cache:
    | { expiresAt: number; value: SecAaplCompanyStatements }
    | undefined
  let inFlight: Promise<SecAaplCompanyStatements> | undefined
  let nextUpstreamRequestAt = 0
  let rateLimitedUntil = 0

  return (userAgent: string) => {
    const cleanUserAgent = userAgent.trim()
    if (!cleanUserAgent) {
      return Promise.reject(new Error('SEC_USER_AGENT is not configured.'))
    }

    if (cache && cache.expiresAt > now()) return Promise.resolve(cache.value)
    if (inFlight) return inFlight

    const request = (async () => {
      const currentTime = now()
      if (rateLimitedUntil > currentTime) {
        throw new SecRateLimitError(
          Math.ceil((rateLimitedUntil - currentTime) / 1000),
        )
      }

      const waitMilliseconds = Math.max(0, nextUpstreamRequestAt - currentTime)
      if (waitMilliseconds > 0) await sleep(waitMilliseconds)

      nextUpstreamRequestAt = now() + MIN_UPSTREAM_INTERVAL_MS
      const response = await fetchImpl(SEC_COMPANY_FACTS_URL, {
        headers: {
          Accept: 'application/json',
          'User-Agent': cleanUserAgent,
        },
        signal: AbortSignal.timeout(15_000),
      })

      if (response.status === 429) {
        const seconds = retryAfterSeconds(response.headers.get('Retry-After'), now())
        rateLimitedUntil = now() + seconds * 1000
        throw new SecRateLimitError(seconds)
      }

      if (!response.ok) {
        throw new Error(`SEC Company Facts returned HTTP ${response.status}.`)
      }

      const snapshot = (await response.json()) as SecCompanyFactsSnapshot
      const value = parseAaplCompanyStatements(snapshot)
      cache = { expiresAt: now() + RESPONSE_CACHE_TTL_MS, value }
      return value
    })()

    inFlight = request
    return request.finally(() => {
      if (inFlight === request) inFlight = undefined
    })
  }
}

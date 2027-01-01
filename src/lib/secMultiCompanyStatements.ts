import type {
  SecMultiCompanyAnnualBalanceSheet,
  SecMultiCompanyAnnualCashFlow,
  SecMultiCompanyBalanceSheetResponse,
  SecMultiCompanyCashFlowResponse,
  SecMultiCompanyDebtComponent,
  SecMultiCompanyDebtValue,
  SecMultiCompanyFact,
  SecMultiCompanyFactsSnapshot,
  SecMultiCompanyInstantSource,
  SecMultiCompanyInstantValue,
  SecMultiCompanySource,
  SecMultiCompanyValue,
  SecMultiCompanyValuationInputsResponse,
} from '../types/secMultiCompany'
import { normalizeTicker } from './secTickerLookup.js'
import { parseSecMultiCompanyIncomeStatement } from './secMultiCompany.js'

const ANNUAL_MIN_DURATION_DAYS = 330
const ANNUAL_MAX_DURATION_DAYS = 400
const MAX_DEI_SHARE_DATE_LAG_DAYS = 90
const ANNUAL_FORMS = ['10-K', '10-K/A'] as const
const VALUATION_INSTANT_TAGS = {
  noncurrentMarketableSecurities: [
    'MarketableSecuritiesNoncurrent',
    'AvailableForSaleSecuritiesDebtSecuritiesNoncurrent',
  ],
} as const
const VALUATION_DURATION_TAGS = {
  incomeBeforeTaxes: [
    'IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest',
    'IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments',
  ],
  incomeTaxExpense: ['IncomeTaxExpenseBenefit'],
} as const

type AnnualForm = (typeof ANNUAL_FORMS)[number]
type ValidAnnualFact = SecMultiCompanyFact & {
  end: string
  filed: string
  accn: string
  form: AnnualForm
}
type InstantAnnualFact = ValidAnnualFact & { start?: undefined }
type DurationAnnualFact = ValidAnnualFact & { start: string }

interface FactCandidate {
  tag: string
  tagOrder: number
  fact: ValidAnnualFact
}

interface CashFlowMetricSpec {
  tags: readonly string[]
  multiplier: 1 | -1
}

const BALANCE_SHEET_TAGS = {
  cashAndCashEquivalents: ['CashAndCashEquivalentsAtCarryingValue'],
  shortTermInvestments: ['ShortTermInvestments', 'MarketableSecuritiesCurrent'],
  accountsReceivable: [
    'AccountsReceivableNetCurrent',
    'AccountsNotesAndLoansReceivableNetCurrent',
  ],
  inventory: ['InventoryNet'],
  totalCurrentAssets: ['AssetsCurrent'],
  propertyPlantAndEquipment: ['PropertyPlantAndEquipmentNet'],
  goodwill: ['Goodwill'],
  intangibleAssets: [
    'IntangibleAssetsNetExcludingGoodwill',
    'FiniteLivedIntangibleAssetsNet',
    'IndefiniteLivedIntangibleAssetsExcludingGoodwill',
  ],
  totalAssets: ['Assets'],
  accountsPayable: ['AccountsPayableCurrent'],
  totalCurrentLiabilities: ['LiabilitiesCurrent'],
  totalLiabilities: ['Liabilities'],
  totalShareholdersEquity: [
    'StockholdersEquity',
    'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest',
  ],
} as const

const DEBT_TAGS = {
  debtCurrent: ['DebtCurrent'],
  shortTermBorrowings: ['ShortTermBorrowings'],
  longTermDebtCurrent: ['LongTermDebtCurrent'],
  commercialPaper: ['CommercialPaper'],
  longTermDebtNoncurrent: ['LongTermDebtNoncurrent'],
  longTermDebtTotal: ['LongTermDebt'],
} as const

const CASH_FLOW_TAGS = {
  netIncome: {
    tags: [
      'NetIncomeLoss',
      'NetIncomeLossAvailableToCommonStockholdersBasic',
    ],
    multiplier: 1,
  },
  depreciationAndAmortization: {
    tags: [
      'DepreciationDepletionAndAmortization',
      'DepreciationDepletionAndAmortizationPropertyPlantAndEquipment',
    ],
    multiplier: 1,
  },
  shareBasedCompensation: {
    tags: ['ShareBasedCompensation'],
    multiplier: 1,
  },
  operatingCashFlow: {
    tags: ['NetCashProvidedByUsedInOperatingActivities'],
    multiplier: 1,
  },
  capitalExpenditures: {
    tags: ['PaymentsToAcquirePropertyPlantAndEquipment'],
    multiplier: -1,
  },
  investingCashFlow: {
    tags: ['NetCashProvidedByUsedInInvestingActivities'],
    multiplier: 1,
  },
  dividendsPaid: {
    tags: ['PaymentsOfDividends', 'PaymentsOfDividendsCommonStock'],
    multiplier: -1,
  },
  shareRepurchases: {
    tags: ['PaymentsForRepurchaseOfCommonStock', 'PaymentsForRepurchaseOfEquity'],
    multiplier: -1,
  },
  financingCashFlow: {
    tags: ['NetCashProvidedByUsedInFinancingActivities'],
    multiplier: 1,
  },
  netChangeInCash: {
    tags: [
      'CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalentsPeriodIncreaseDecreaseIncludingExchangeRateEffect',
      'CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalentsIncludingDisposalGroupAndDiscontinuedOperationPeriodIncreaseDecreaseIncludingExchangeRateEffect',
    ],
    multiplier: 1,
  },
} satisfies Record<
  Exclude<keyof SecMultiCompanyAnnualCashFlow, 'fiscalYear' | 'periodEnd'>,
  CashFlowMetricSpec
>

type BalanceMetric = Exclude<
  keyof SecMultiCompanyAnnualBalanceSheet,
  'fiscalYear' | 'periodEnd' | 'shortTermDebt' | 'longTermDebt'
>
type CashFlowMetric = Exclude<
  keyof SecMultiCompanyAnnualCashFlow,
  'fiscalYear' | 'periodEnd'
>

interface BalanceCandidates extends Record<BalanceMetric, FactCandidate[]> {
  debtCurrent: FactCandidate[]
  shortTermBorrowings: FactCandidate[]
  longTermDebtCurrent: FactCandidate[]
  commercialPaper: FactCandidate[]
  longTermDebtNoncurrent: FactCandidate[]
  longTermDebtTotal: FactCandidate[]
}

function isValidDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false
  }
  const timestamp = Date.parse(`${value}T00:00:00Z`)
  return (
    Number.isFinite(timestamp) &&
    new Date(timestamp).toISOString().slice(0, 10) === value
  )
}

function hasValidAnnualMetadata(
  fact: SecMultiCompanyFact,
): fact is ValidAnnualFact {
  return (
    (fact.form === '10-K' || fact.form === '10-K/A') &&
    isValidDate(fact.end) &&
    isValidDate(fact.filed) &&
    typeof fact.accn === 'string' &&
    fact.accn.length > 0 &&
    Number.isFinite(fact.val)
  )
}

function isInstantAnnualFact(
  fact: SecMultiCompanyFact,
): fact is InstantAnnualFact {
  return hasValidAnnualMetadata(fact) && fact.start === undefined
}

function isDurationAnnualFact(
  fact: SecMultiCompanyFact,
): fact is DurationAnnualFact {
  if (!hasValidAnnualMetadata(fact) || !isValidDate(fact.start)) return false
  const durationDays =
    (Date.parse(`${fact.end}T00:00:00Z`) -
      Date.parse(`${fact.start}T00:00:00Z`)) /
    (24 * 60 * 60 * 1000)
  return (
    Number.isFinite(durationDays) &&
    durationDays >= ANNUAL_MIN_DURATION_DAYS &&
    durationDays <= ANNUAL_MAX_DURATION_DAYS
  )
}

function candidatesForMetric(
  snapshot: SecMultiCompanyFactsSnapshot,
  tags: readonly string[],
  unit: string,
  periodType: 'instant' | 'duration',
  namespace: 'us-gaap' | 'dei' = 'us-gaap',
): FactCandidate[] {
  const concepts = snapshot.facts[namespace]
  if (!concepts) return []

  return tags.flatMap((tag, tagOrder) => {
    const facts = concepts[tag]?.units?.[unit] ?? []
    const eligible =
      periodType === 'instant'
        ? facts.filter(isInstantAnnualFact)
        : facts.filter(isDurationAnnualFact)
    return eligible.map((fact) => ({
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

function latestEntityShareCandidate(
  candidates: FactCandidate[],
  periodEnd: string,
): FactCandidate | undefined {
  const periodEndTime = Date.parse(`${periodEnd}T00:00:00Z`)
  return candidates
    .filter((candidate) => {
      const daysAfterPeriodEnd =
        (Date.parse(`${candidate.fact.end}T00:00:00Z`) - periodEndTime) /
        (24 * 60 * 60 * 1000)
      return (
        daysAfterPeriodEnd >= 0 &&
        daysAfterPeriodEnd <= MAX_DEI_SHARE_DATE_LAG_DAYS
      )
    })
    .sort(
      (left, right) =>
        right.fact.end.localeCompare(left.fact.end) ||
        right.fact.filed.localeCompare(left.fact.filed) ||
        right.fact.accn.localeCompare(left.fact.accn) ||
        left.tagOrder - right.tagOrder,
    )[0]
}

function isDurationCandidate(
  candidate: FactCandidate,
): candidate is FactCandidate & { fact: DurationAnnualFact } {
  return isDurationAnnualFact(candidate.fact)
}

function recentPeriodEnds(candidates: FactCandidate[][]): string[] {
  return [
    ...new Set(candidates.flat().map((candidate) => candidate.fact.end)),
  ]
    .sort((left, right) => right.localeCompare(left))
    .slice(0, 5)
    .reverse()
}

function latestPeriodEnd(
  candidates: FactCandidate[][],
  additionalPeriodEnds: string[],
): string | undefined {
  return [
    ...new Set([
      ...candidates.flat().map((candidate) => candidate.fact.end),
      ...additionalPeriodEnds,
    ]),
  ]
    .sort((left, right) => left.localeCompare(right))
    .at(-1)
}

function normalizeCik(input: string): string | null {
  const digits = input.trim()
  if (!/^\d{1,10}$/.test(digits) || /^0+$/.test(digits)) return null
  return digits.padStart(10, '0')
}

function companyIdentity(
  snapshot: SecMultiCompanyFactsSnapshot,
  ticker: string,
  cik: string,
): { ticker: string; cik: string; companyName: string } {
  const normalizedTicker = normalizeTicker(ticker)
  const normalizedCik = normalizeCik(cik)
  if (
    !normalizedTicker ||
    !normalizedCik ||
    !Number.isSafeInteger(snapshot.cik) ||
    String(snapshot.cik) !== normalizedCik.replace(/^0+/, '') ||
    !snapshot.entityName.trim()
  ) {
    throw new Error('Company facts do not match the requested company.')
  }
  return {
    ticker: normalizedTicker,
    cik: normalizedCik,
    companyName: snapshot.entityName,
  }
}

function filingUrl(cik: string, accessionNumber: string): string {
  return `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accessionNumber.replaceAll('-', '')}/${accessionNumber}-index.html`
}

function instantSource(
  candidate: FactCandidate,
  cik: string,
): SecMultiCompanyInstantSource {
  return {
    tag: candidate.tag,
    form: candidate.fact.form,
    accessionNumber: candidate.fact.accn,
    filed: candidate.fact.filed,
    filingUrl: filingUrl(cik, candidate.fact.accn),
    periodEnd: candidate.fact.end,
  }
}

function durationSource(
  candidate: FactCandidate & { fact: DurationAnnualFact },
  cik: string,
): SecMultiCompanySource {
  return {
    tag: candidate.tag,
    form: candidate.fact.form,
    accessionNumber: candidate.fact.accn,
    filed: candidate.fact.filed,
    filingUrl: filingUrl(cik, candidate.fact.accn),
    periodStart: candidate.fact.start,
    periodEnd: candidate.fact.end,
  }
}

function instantValueForPeriod(
  candidates: FactCandidate[],
  periodEnd: string,
  cik: string,
): SecMultiCompanyInstantValue {
  const candidate = latestFiledCandidate(candidates, periodEnd)
  if (!candidate) return { value: null, unit: null, source: null }
  return {
    value: candidate.fact.val,
    unit: 'USD',
    source: instantSource(candidate, cik),
  }
}

function debtComponent(
  name: SecMultiCompanyDebtComponent['name'],
  candidate: FactCandidate,
  cik: string,
  multiplier: 1 | -1 = 1,
): SecMultiCompanyDebtComponent {
  const transformed = candidate.fact.val * multiplier
  return {
    name,
    value: transformed === 0 ? 0 : transformed,
    source: instantSource(candidate, cik),
  }
}

function debtValue(
  components: SecMultiCompanyDebtComponent[],
): SecMultiCompanyDebtValue {
  if (components.length === 0) {
    return { value: null, unit: null, source: null, components }
  }
  const value = components.reduce((total, component) => total + component.value, 0)
  return {
    value: value === 0 ? 0 : value,
    unit: 'USD',
    source: components.length === 1 ? components[0]!.source : null,
    components,
  }
}

function shortTermDebtValueForPeriod(
  candidates: BalanceCandidates,
  periodEnd: string,
  cik: string,
): SecMultiCompanyDebtValue {
  const debtCurrent = latestFiledCandidate(candidates.debtCurrent, periodEnd)
  if (debtCurrent) {
    return debtValue([
      debtComponent('debtCurrentIncludingLeases', debtCurrent, cik),
    ])
  }

  const shortTermBorrowings = latestFiledCandidate(
    candidates.shortTermBorrowings,
    periodEnd,
  )
  const longTermCurrent = latestFiledCandidate(
    candidates.longTermDebtCurrent,
    periodEnd,
  )
  const commercialPaper = latestFiledCandidate(
    candidates.commercialPaper,
    periodEnd,
  )
  const components: SecMultiCompanyDebtComponent[] = []
  if (shortTermBorrowings) {
    components.push(
      debtComponent('shortTermBorrowings', shortTermBorrowings, cik),
    )
  } else if (commercialPaper) {
    components.push(debtComponent('commercialPaper', commercialPaper, cik))
  }
  if (longTermCurrent) {
    components.push(
      debtComponent('longTermDebtCurrent', longTermCurrent, cik),
    )
  }
  return debtValue(components)
}

function longTermDebtValueForPeriod(
  candidates: BalanceCandidates,
  periodEnd: string,
  cik: string,
): SecMultiCompanyDebtValue {
  const debtCandidate = latestFiledCandidate(
    [
      ...candidates.longTermDebtNoncurrent,
      ...candidates.longTermDebtTotal.map((candidate) => ({
        ...candidate,
        tagOrder: candidate.tagOrder + 1,
      })),
    ],
    periodEnd,
  )
  if (!debtCandidate) return debtValue([])
  if (debtCandidate.tag === 'LongTermDebtNoncurrent') {
    return debtValue([
      debtComponent('longTermDebtNoncurrent', debtCandidate, cik),
    ])
  }

  const current = latestFiledCandidate(
    candidates.longTermDebtCurrent,
    periodEnd,
  )
  const components = [debtComponent('longTermDebtTotal', debtCandidate, cik)]
  if (current) {
    components.push(
      debtComponent('currentPortionDeduction', current, cik, -1),
    )
  }
  return debtValue(components)
}

function durationValueForPeriod(
  candidates: FactCandidate[],
  periodEnd: string,
  cik: string,
  multiplier: 1 | -1 = 1,
): SecMultiCompanyValue {
  const candidate = latestFiledCandidate(candidates, periodEnd)
  if (!candidate || !isDurationCandidate(candidate)) {
    return { value: null, unit: null, source: null }
  }
  const transformed = candidate.fact.val * multiplier
  return {
    value: transformed === 0 ? 0 : transformed,
    unit: 'USD',
    source: durationSource(candidate, cik),
  }
}

function balanceCandidates(
  snapshot: SecMultiCompanyFactsSnapshot,
): BalanceCandidates {
  return {
    cashAndCashEquivalents: candidatesForMetric(
      snapshot,
      BALANCE_SHEET_TAGS.cashAndCashEquivalents,
      'USD',
      'instant',
    ),
    shortTermInvestments: candidatesForMetric(
      snapshot,
      BALANCE_SHEET_TAGS.shortTermInvestments,
      'USD',
      'instant',
    ),
    accountsReceivable: candidatesForMetric(
      snapshot,
      BALANCE_SHEET_TAGS.accountsReceivable,
      'USD',
      'instant',
    ),
    inventory: candidatesForMetric(
      snapshot,
      BALANCE_SHEET_TAGS.inventory,
      'USD',
      'instant',
    ),
    totalCurrentAssets: candidatesForMetric(
      snapshot,
      BALANCE_SHEET_TAGS.totalCurrentAssets,
      'USD',
      'instant',
    ),
    propertyPlantAndEquipment: candidatesForMetric(
      snapshot,
      BALANCE_SHEET_TAGS.propertyPlantAndEquipment,
      'USD',
      'instant',
    ),
    goodwill: candidatesForMetric(
      snapshot,
      BALANCE_SHEET_TAGS.goodwill,
      'USD',
      'instant',
    ),
    intangibleAssets: candidatesForMetric(
      snapshot,
      BALANCE_SHEET_TAGS.intangibleAssets,
      'USD',
      'instant',
    ),
    totalAssets: candidatesForMetric(
      snapshot,
      BALANCE_SHEET_TAGS.totalAssets,
      'USD',
      'instant',
    ),
    accountsPayable: candidatesForMetric(
      snapshot,
      BALANCE_SHEET_TAGS.accountsPayable,
      'USD',
      'instant',
    ),
    totalCurrentLiabilities: candidatesForMetric(
      snapshot,
      BALANCE_SHEET_TAGS.totalCurrentLiabilities,
      'USD',
      'instant',
    ),
    totalLiabilities: candidatesForMetric(
      snapshot,
      BALANCE_SHEET_TAGS.totalLiabilities,
      'USD',
      'instant',
    ),
    totalShareholdersEquity: candidatesForMetric(
      snapshot,
      BALANCE_SHEET_TAGS.totalShareholdersEquity,
      'USD',
      'instant',
    ),
    debtCurrent: candidatesForMetric(
      snapshot,
      DEBT_TAGS.debtCurrent,
      'USD',
      'instant',
    ),
    shortTermBorrowings: candidatesForMetric(
      snapshot,
      DEBT_TAGS.shortTermBorrowings,
      'USD',
      'instant',
    ),
    longTermDebtCurrent: candidatesForMetric(
      snapshot,
      DEBT_TAGS.longTermDebtCurrent,
      'USD',
      'instant',
    ),
    commercialPaper: candidatesForMetric(
      snapshot,
      DEBT_TAGS.commercialPaper,
      'USD',
      'instant',
    ),
    longTermDebtNoncurrent: candidatesForMetric(
      snapshot,
      DEBT_TAGS.longTermDebtNoncurrent,
      'USD',
      'instant',
    ),
    longTermDebtTotal: candidatesForMetric(
      snapshot,
      DEBT_TAGS.longTermDebtTotal,
      'USD',
      'instant',
    ),
  }
}

function cashFlowCandidates(snapshot: SecMultiCompanyFactsSnapshot) {
  return {
    netIncome: candidatesForMetric(
      snapshot,
      CASH_FLOW_TAGS.netIncome.tags,
      'USD',
      'duration',
    ),
    depreciationAndAmortization: candidatesForMetric(
      snapshot,
      CASH_FLOW_TAGS.depreciationAndAmortization.tags,
      'USD',
      'duration',
    ),
    shareBasedCompensation: candidatesForMetric(
      snapshot,
      CASH_FLOW_TAGS.shareBasedCompensation.tags,
      'USD',
      'duration',
    ),
    operatingCashFlow: candidatesForMetric(
      snapshot,
      CASH_FLOW_TAGS.operatingCashFlow.tags,
      'USD',
      'duration',
    ),
    capitalExpenditures: candidatesForMetric(
      snapshot,
      CASH_FLOW_TAGS.capitalExpenditures.tags,
      'USD',
      'duration',
    ),
    investingCashFlow: candidatesForMetric(
      snapshot,
      CASH_FLOW_TAGS.investingCashFlow.tags,
      'USD',
      'duration',
    ),
    dividendsPaid: candidatesForMetric(
      snapshot,
      CASH_FLOW_TAGS.dividendsPaid.tags,
      'USD',
      'duration',
    ),
    shareRepurchases: candidatesForMetric(
      snapshot,
      CASH_FLOW_TAGS.shareRepurchases.tags,
      'USD',
      'duration',
    ),
    financingCashFlow: candidatesForMetric(
      snapshot,
      CASH_FLOW_TAGS.financingCashFlow.tags,
      'USD',
      'duration',
    ),
    netChangeInCash: candidatesForMetric(
      snapshot,
      CASH_FLOW_TAGS.netChangeInCash.tags,
      'USD',
      'duration',
    ),
  } satisfies Record<CashFlowMetric, FactCandidate[]>
}

function buildBalanceSheetYear(
  candidates: BalanceCandidates,
  periodEnd: string,
  cik: string,
): SecMultiCompanyAnnualBalanceSheet {
  const value = (metric: BalanceMetric) =>
    instantValueForPeriod(candidates[metric], periodEnd, cik)
  return {
    fiscalYear: Number(periodEnd.slice(0, 4)),
    periodEnd,
    cashAndCashEquivalents: value('cashAndCashEquivalents'),
    shortTermInvestments: value('shortTermInvestments'),
    accountsReceivable: value('accountsReceivable'),
    inventory: value('inventory'),
    totalCurrentAssets: value('totalCurrentAssets'),
    propertyPlantAndEquipment: value('propertyPlantAndEquipment'),
    goodwill: value('goodwill'),
    intangibleAssets: value('intangibleAssets'),
    totalAssets: value('totalAssets'),
    accountsPayable: value('accountsPayable'),
    shortTermDebt: shortTermDebtValueForPeriod(candidates, periodEnd, cik),
    totalCurrentLiabilities: value('totalCurrentLiabilities'),
    longTermDebt: longTermDebtValueForPeriod(candidates, periodEnd, cik),
    totalLiabilities: value('totalLiabilities'),
    totalShareholdersEquity: value('totalShareholdersEquity'),
  }
}

function buildCashFlowYear(
  candidates: Record<CashFlowMetric, FactCandidate[]>,
  periodEnd: string,
  cik: string,
): SecMultiCompanyAnnualCashFlow {
  const value = (metric: CashFlowMetric) =>
    durationValueForPeriod(
      candidates[metric],
      periodEnd,
      cik,
      CASH_FLOW_TAGS[metric].multiplier,
    )
  return {
    fiscalYear: Number(periodEnd.slice(0, 4)),
    periodEnd,
    netIncome: value('netIncome'),
    depreciationAndAmortization: value('depreciationAndAmortization'),
    shareBasedCompensation: value('shareBasedCompensation'),
    operatingCashFlow: value('operatingCashFlow'),
    capitalExpenditures: value('capitalExpenditures'),
    investingCashFlow: value('investingCashFlow'),
    dividendsPaid: value('dividendsPaid'),
    shareRepurchases: value('shareRepurchases'),
    financingCashFlow: value('financingCashFlow'),
    netChangeInCash: value('netChangeInCash'),
  }
}

export function parseSecMultiCompanyBalanceSheet(
  snapshot: SecMultiCompanyFactsSnapshot,
  ticker: string,
  cik: string,
): SecMultiCompanyBalanceSheetResponse {
  const identity = companyIdentity(snapshot, ticker, cik)
  const income = parseSecMultiCompanyIncomeStatement(
    snapshot,
    identity.ticker,
    identity.cik,
  )
  const candidates = balanceCandidates(snapshot)
  const years = income.years.map((year) =>
    buildBalanceSheetYear(candidates, year.periodEnd, identity.cik),
  )
  return { ...identity, years }
}

export function parseSecMultiCompanyCashFlow(
  snapshot: SecMultiCompanyFactsSnapshot,
  ticker: string,
  cik: string,
): SecMultiCompanyCashFlowResponse {
  const identity = companyIdentity(snapshot, ticker, cik)
  const candidates = cashFlowCandidates(snapshot)
  const years = recentPeriodEnds(Object.values(candidates)).map((periodEnd) =>
    buildCashFlowYear(candidates, periodEnd, identity.cik),
  )
  return { ...identity, years }
}

export function parseSecMultiCompanyValuationInputs(
  snapshot: SecMultiCompanyFactsSnapshot,
  ticker: string,
  cik: string,
): SecMultiCompanyValuationInputsResponse {
  const identity = companyIdentity(snapshot, ticker, cik)
  const income = parseSecMultiCompanyIncomeStatement(
    snapshot,
    identity.ticker,
    identity.cik,
  )
  const balance = balanceCandidates(snapshot)
  const cashFlow = cashFlowCandidates(snapshot)
  const weightedAverageShares = candidatesForMetric(
    snapshot,
    ['WeightedAverageNumberOfDilutedSharesOutstanding'],
    'shares',
    'duration',
  )
  const entityShares = candidatesForMetric(
    snapshot,
    ['EntityCommonStockSharesOutstanding'],
    'shares',
    'instant',
    'dei',
  )
  const noncurrentMarketableSecurities = candidatesForMetric(
    snapshot,
    VALUATION_INSTANT_TAGS.noncurrentMarketableSecurities,
    'USD',
    'instant',
  )
  const incomeBeforeTaxes = candidatesForMetric(
    snapshot,
    VALUATION_DURATION_TAGS.incomeBeforeTaxes,
    'USD',
    'duration',
  )
  const incomeTaxExpense = candidatesForMetric(
    snapshot,
    VALUATION_DURATION_TAGS.incomeTaxExpense,
    'USD',
    'duration',
  )
  const periodEnd = latestPeriodEnd([
    ...Object.values(balance),
    ...Object.values(cashFlow),
  ], income.years.map((year) => year.periodEnd))
  if (!periodEnd) {
    throw new Error('No annual SEC period is available for valuation inputs.')
  }
  const incomeYear = income.years.find((year) => year.periodEnd === periodEnd)
  const selectedDilutedShares = latestFiledCandidate(
    weightedAverageShares,
    periodEnd,
  )
  const dilutedShares =
    selectedDilutedShares && isDurationCandidate(selectedDilutedShares)
      ? {
          value: selectedDilutedShares.fact.val,
          unit: 'shares' as const,
          source: durationSource(selectedDilutedShares, identity.cik),
        }
      : { value: null, unit: null, source: null }
  const selectedSharesOutstanding = latestEntityShareCandidate(
    entityShares,
    periodEnd,
  )
  const sharesOutstanding = selectedSharesOutstanding
    ? {
        value: selectedSharesOutstanding.fact.val,
        unit: 'shares' as const,
        source: instantSource(selectedSharesOutstanding, identity.cik),
      }
    : { value: null, unit: null, source: null }
  const flow = (metric: CashFlowMetric) =>
    durationValueForPeriod(
      cashFlow[metric],
      periodEnd,
      identity.cik,
      CASH_FLOW_TAGS[metric].multiplier,
    )
  const balanceValue = (metric: BalanceMetric) =>
    instantValueForPeriod(balance[metric], periodEnd, identity.cik)

  return {
    ...identity,
    fiscalYear: Number(periodEnd.slice(0, 4)),
    periodEnd,
    industry: {
      sicCode: null,
      sicDescription: null,
      dcfEligibility: 'unknown',
    },
    revenue: incomeYear?.revenue ?? { value: null, unit: null, source: null },
    operatingIncome: incomeYear?.operatingIncome ?? {
      value: null,
      unit: null,
      source: null,
    },
    incomeBeforeTaxes: durationValueForPeriod(
      incomeBeforeTaxes,
      periodEnd,
      identity.cik,
    ),
    incomeTaxExpense: durationValueForPeriod(
      incomeTaxExpense,
      periodEnd,
      identity.cik,
    ),
    netIncome: incomeYear?.netIncome ?? { value: null, unit: null, source: null },
    operatingCashFlow: flow('operatingCashFlow'),
    capitalExpenditures: flow('capitalExpenditures'),
    depreciationAndAmortization: flow('depreciationAndAmortization'),
    cashAndCashEquivalents: balanceValue('cashAndCashEquivalents'),
    shortTermInvestments: balanceValue('shortTermInvestments'),
    noncurrentMarketableSecurities: instantValueForPeriod(
      noncurrentMarketableSecurities,
      periodEnd,
      identity.cik,
    ),
    shortTermDebt: shortTermDebtValueForPeriod(
      balance,
      periodEnd,
      identity.cik,
    ),
    longTermDebt: longTermDebtValueForPeriod(
      balance,
      periodEnd,
      identity.cik,
    ),
    dilutedShares,
    sharesOutstanding,
  }
}

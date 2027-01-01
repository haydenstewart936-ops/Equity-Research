import type {
  SecAaplIncomeStatementResponse,
  SecAnnualIncomeStatement,
  SecIncomeStatementSource,
  SecIncomeStatementValue,
  SecShareCountValue,
} from '../types/sec'

export const APPLE_CIK = '0000320193'
export const SEC_COMPANY_FACTS_URL =
  `https://data.sec.gov/api/xbrl/companyfacts/CIK${APPLE_CIK}.json`

const ANNUAL_MIN_DURATION_DAYS = 330
const ANNUAL_MAX_DURATION_DAYS = 400
const RESPONSE_CACHE_TTL_MS = 6 * 60 * 60 * 1000
const MIN_UPSTREAM_INTERVAL_MS = 1000
const DEFAULT_RETRY_AFTER_SECONDS = 5

export interface SecCompanyFact {
  start?: string
  end: string
  val: number
  accn: string
  form: string
  filed: string
  fy?: number
  fp?: string
}

interface SecFactConcept {
  units?: Record<string, SecCompanyFact[] | undefined>
}

export interface SecCompanyFactsSnapshot {
  cik: number
  entityName: string
  facts: {
    'us-gaap'?: Record<string, SecFactConcept | undefined>
  }
}

type IncomeStatementMetric = 'revenue' | 'operatingIncome' | 'netIncome'

const TAG_ALIASES: Record<IncomeStatementMetric, readonly string[]> = {
  revenue: [
    'RevenueFromContractWithCustomerExcludingAssessedTax',
    'SalesRevenueNet',
    'Revenues',
  ],
  operatingIncome: ['OperatingIncomeLoss', 'OperatingIncome'],
  netIncome: ['NetIncomeLoss', 'ProfitLoss'],
}

interface FactCandidate {
  tag: string
  tagOrder: number
  fact: SecCompanyFact
}

function isAnnual10KFact(fact: SecCompanyFact): boolean {
  if (
    (fact.form !== '10-K' && fact.form !== '10-K/A') ||
    !fact.start ||
    !fact.end ||
    !fact.filed ||
    !fact.accn ||
    !Number.isFinite(fact.val)
  ) {
    return false
  }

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
  metric: IncomeStatementMetric,
): FactCandidate[] {
  const usGaap = snapshot.facts['us-gaap']

  if (!usGaap) return []

  return TAG_ALIASES[metric].flatMap((tag, tagOrder) => {
    const facts = usGaap[tag]?.units?.USD ?? []

    return facts
      .filter(isAnnual10KFact)
      .map((fact) => ({ tag, tagOrder, fact }))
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

function filingUrl(accessionNumber: string): string {
  const accessionDirectory = accessionNumber.replaceAll('-', '')
  return `https://www.sec.gov/Archives/edgar/data/320193/${accessionDirectory}/${accessionNumber}-index.html`
}

function sourceForCandidate(candidate: FactCandidate): SecIncomeStatementSource {
  return {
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
}

function valueForPeriod(
  candidates: FactCandidate[],
  periodEnd: string,
): SecIncomeStatementValue {
  const candidate = latestFiledCandidate(candidates, periodEnd)

  if (!candidate) {
    return { value: null, unit: null, source: null }
  }

  return {
    value: candidate.fact.val,
    unit: 'USD',
    source: sourceForCandidate(candidate),
  }
}

function shareCountValueForPeriod(
  candidates: FactCandidate[],
  periodEnd: string,
): SecShareCountValue {
  const candidate = latestFiledCandidate(candidates, periodEnd)

  if (!candidate) {
    return { value: null, unit: null, source: null }
  }

  return {
    value: candidate.fact.val,
    unit: 'shares',
    source: sourceForCandidate(candidate),
  }
}

export function parseAaplCompanyFacts(
  snapshot: SecCompanyFactsSnapshot,
): SecAaplIncomeStatementResponse {
  if (snapshot.cik !== 320193) {
    throw new Error('SEC Company Facts response did not match Apple’s CIK.')
  }

  const metricCandidates = {
    revenue: candidatesForMetric(snapshot, 'revenue'),
    operatingIncome: candidatesForMetric(snapshot, 'operatingIncome'),
    netIncome: candidatesForMetric(snapshot, 'netIncome'),
  }
  const dilutedShareCandidates = (
    snapshot.facts['us-gaap']?.WeightedAverageNumberOfDilutedSharesOutstanding
      ?.units?.shares ?? []
  )
    .filter(isAnnual10KFact)
    .map((fact) => ({
      tag: 'WeightedAverageNumberOfDilutedSharesOutstanding',
      tagOrder: 0,
      fact,
    }))
  const periodEnds = [
    ...new Set(
      Object.values(metricCandidates)
        .flat()
        .map((candidate) => candidate.fact.end),
    ),
  ]
    .sort((left, right) => right.localeCompare(left))
    .slice(0, 5)
    .reverse()

  const years: SecAnnualIncomeStatement[] = periodEnds.map((periodEnd) => ({
    fiscalYear: Number(periodEnd.slice(0, 4)),
    periodEnd,
    revenue: valueForPeriod(metricCandidates.revenue, periodEnd),
    operatingIncome: valueForPeriod(
      metricCandidates.operatingIncome,
      periodEnd,
    ),
    netIncome: valueForPeriod(metricCandidates.netIncome, periodEnd),
    weightedAverageDilutedShares: shareCountValueForPeriod(
      dilutedShareCandidates,
      periodEnd,
    ),
  }))

  return {
    ticker: 'AAPL',
    cik: APPLE_CIK,
    companyName: snapshot.entityName,
    years,
  }
}

export class SecRateLimitError extends Error {
  readonly retryAfterSeconds: number

  constructor(retryAfterSeconds: number) {
    super('The SEC temporarily rate limited this request.')
    this.name = 'SecRateLimitError'
    this.retryAfterSeconds = retryAfterSeconds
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

export function createCachedAaplIncomeStatementLoader(
  options: CachedLoaderOptions = {},
): (userAgent: string) => Promise<SecAaplIncomeStatementResponse> {
  const fetchImpl = options.fetchImpl ?? fetch
  const now = options.now ?? Date.now
  const sleep =
    options.sleep ??
    ((milliseconds: number) =>
      new Promise<void>((resolve) => setTimeout(resolve, milliseconds)))

  let cache:
    | { expiresAt: number; value: SecAaplIncomeStatementResponse }
    | undefined
  let inFlight: Promise<SecAaplIncomeStatementResponse> | undefined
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
      const value = parseAaplCompanyFacts(snapshot)
      cache = { expiresAt: now() + RESPONSE_CACHE_TTL_MS, value }
      return value
    })()

    inFlight = request
    return request.finally(() => {
      if (inFlight === request) inFlight = undefined
    })
  }
}

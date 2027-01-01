import { createSecTickerLookup, normalizeTicker } from './secTickerLookup.js'
import type {
  SecMultiCompanyFact,
  SecMultiCompanyFactsSnapshot,
  SecMultiCompanyDcfEligibility,
  SecMultiCompanyIndustry,
  SecMultiCompanyIncomeStatementResponse,
  SecMultiCompanySource,
  SecMultiCompanyValue,
  SecTickerSearchMatch,
} from '../types/secMultiCompany'

export const SEC_COMPANY_TICKERS_URL =
  'https://www.sec.gov/files/company_tickers.json'
export const SEC_COMPANY_FACTS_BASE_URL =
  'https://data.sec.gov/api/xbrl/companyfacts/CIK'
export const SEC_COMPANY_SUBMISSIONS_BASE_URL =
  'https://data.sec.gov/submissions/CIK'

const ANNUAL_MIN_DURATION_DAYS = 330
const ANNUAL_MAX_DURATION_DAYS = 400
const RESPONSE_CACHE_TTL_MS = 6 * 60 * 60 * 1000
const MIN_UPSTREAM_INTERVAL_MS = 1000
const DEFAULT_RETRY_AFTER_SECONDS = 5
const MAX_FACTS_CACHE_ENTRIES = 50

interface SecCompanyTickerRow {
  ticker: string
  cik: string
  title: string
}

export interface SecCompanyTickerDirectory {
  companies: SecCompanyTickerRow[]
  lookup(ticker: unknown): SecCompanyTickerRow | null
}

export interface SecCompanySubmissions {
  cik: string
  sicCode: string | null
  sicDescription: string | null
}

export class SecMultiCompanyRateLimitError extends Error {
  readonly retryAfterSeconds: number

  constructor(retryAfterSeconds: number) {
    super('SEC rate limit reached.')
    this.name = 'SecMultiCompanyRateLimitError'
    this.retryAfterSeconds = retryAfterSeconds
  }
}

export interface SecMultiCompanyClientOptions {
  fetchImpl?: typeof fetch
  now?: () => number
  sleep?: (milliseconds: number) => Promise<void>
  minUpstreamIntervalMs?: number
  cacheTtlMs?: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasControlCharacters(value: string): boolean {
  return [...value].some((character) => {
    const code = character.charCodeAt(0)
    return code < 0x20 || code === 0x7f
  })
}

function normalizeCik(input: unknown): string | null {
  let digits: string
  if (typeof input === 'number' && Number.isSafeInteger(input) && input > 0) {
    digits = String(input)
  } else if (typeof input === 'string') {
    digits = input.trim()
  } else {
    return null
  }

  if (!/^\d{1,10}$/.test(digits) || /^0+$/.test(digits)) return null
  return digits.padStart(10, '0')
}

export function parseSecCompanyTickerDirectory(
  input: unknown,
): SecCompanyTickerDirectory {
  const rawRows = isRecord(input) ? input : {}
  const lookup = createSecTickerLookup(rawRows)
  const companiesByTicker = new Map<string, SecCompanyTickerRow>()

  for (const value of Object.values(rawRows)) {
    if (!isRecord(value)) continue
    const ticker = normalizeTicker(value.ticker)
    const cik = normalizeCik(value.cik_str)
    const title = typeof value.title === 'string' ? value.title.trim() : ''
    if (!ticker || !cik || !title) continue

    const found = lookup(ticker)
    if (!found || found.cik !== cik || found.title !== title) continue
    companiesByTicker.set(ticker, { ticker, cik, title })
  }

  const companies = [...companiesByTicker.values()].sort((a, b) =>
    a.ticker.localeCompare(b.ticker),
  )

  return {
    companies,
    lookup(ticker: unknown): SecCompanyTickerRow | null {
      const normalized = normalizeTicker(ticker)
      const match = normalized ? lookup(normalized) : null
      if (!normalized || !match) return null

      const canonical = companiesByTicker.get(normalized)
      if (canonical) return canonical
      const alias = companies.find(
        (company) => company.cik === match.cik && company.title === match.title,
      )
      return alias ? { ...alias, ticker: normalized } : null
    },
  }
}

export function classifySecCompanySic(
  sicCode: string | null,
): SecMultiCompanyDcfEligibility {
  if (!sicCode || !/^\d{4}$/.test(sicCode)) return 'unknown'
  const sic = Number(sicCode)
  if (sic === 6798) return 'reit'
  if (sic >= 6000 && sic <= 6199) return 'bank'
  if (sic >= 6300 && sic <= 6399) return 'insurer'
  return 'eligible'
}

export function industryFromSecCompanySubmissions(
  submissions: SecCompanySubmissions,
): SecMultiCompanyIndustry {
  return {
    sicCode: submissions.sicCode,
    sicDescription: submissions.sicDescription,
    dcfEligibility: classifySecCompanySic(submissions.sicCode),
  }
}

export function parseSecCompanySubmissions(
  input: unknown,
  expectedCik: string,
): SecCompanySubmissions {
  const normalizedCik = normalizeCik(expectedCik)
  if (
    !normalizedCik ||
    !isRecord(input) ||
    normalizeCik(input.cik) !== normalizedCik
  ) {
    throw new Error('SEC returned invalid company submissions.')
  }

  const sicCode =
    typeof input.sic === 'string' && /^\d{4}$/.test(input.sic.trim())
      ? input.sic.trim()
      : typeof input.sic === 'number' &&
          Number.isInteger(input.sic) &&
          input.sic >= 0 &&
          input.sic <= 9999
        ? String(input.sic).padStart(4, '0')
        : null
  const sicDescription =
    typeof input.sicDescription === 'string' && input.sicDescription.trim()
      ? input.sicDescription.trim()
      : null

  return { cik: normalizedCik, sicCode, sicDescription }
}

function normalizeSearchQuery(query: unknown): string | null {
  if (typeof query !== 'string') return null
  const trimmed = query.trim()
  if (!trimmed || trimmed.length > 100 || hasControlCharacters(trimmed)) {
    return null
  }
  return trimmed.toLocaleUpperCase('en-US')
}

export function searchSecCompanies(
  directory: SecCompanyTickerDirectory,
  query: string,
  limit = 10,
): SecTickerSearchMatch[] {
  const normalizedQuery = normalizeSearchQuery(query)
  if (!normalizedQuery) return []
  const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 10) : 10
  const normalizedTickerQuery = normalizedQuery.replaceAll('.', '-')
  const tickerMatchRank = (ticker: string) => {
    const normalizedTicker = ticker.replaceAll('.', '-')
    if (normalizedTicker === normalizedTickerQuery) return 0
    if (normalizedTicker.startsWith(normalizedTickerQuery)) return 1
    if (normalizedTicker.includes(normalizedTickerQuery)) return 2
    return 3
  }

  const seenCiks = new Set<string>()
  return directory.companies
    .filter(
      (company) =>
        company.ticker.replaceAll('.', '-').includes(normalizedTickerQuery) ||
        company.title.toLocaleUpperCase('en-US').includes(normalizedQuery),
    )
    .sort((left, right) => {
      return (
        tickerMatchRank(left.ticker) - tickerMatchRank(right.ticker) ||
        Number(/[.-]/.test(left.ticker)) - Number(/[.-]/.test(right.ticker)) ||
        left.ticker.length - right.ticker.length ||
        left.ticker.localeCompare(right.ticker)
      )
    })
    .filter((company) => {
      if (seenCiks.has(company.cik)) return false
      seenCiks.add(company.cik)
      return true
    })
    .slice(0, safeLimit)
    .map(({ ticker, cik, title }) => ({ ticker, cik, title }))
}

function retryAfterSeconds(header: string | null, now: number): number {
  if (!header) return DEFAULT_RETRY_AFTER_SECONDS
  const seconds = Number(header)
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds)

  const retryAt = Date.parse(header)
  if (!Number.isFinite(retryAt)) return DEFAULT_RETRY_AFTER_SECONDS
  return Math.max(0, Math.ceil((retryAt - now) / 1000))
}

function isFactsSnapshot(value: unknown): value is SecMultiCompanyFactsSnapshot {
  return (
    isRecord(value) &&
    Number.isSafeInteger(value.cik) &&
    typeof value.entityName === 'string' &&
    isRecord(value.facts)
  )
}

export function createCachedSecMultiCompanyClient(
  options: SecMultiCompanyClientOptions = {},
) {
  const fetchImpl = options.fetchImpl ?? fetch
  const now = options.now ?? Date.now
  const sleep =
    options.sleep ?? ((milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds)))
  const minUpstreamIntervalMs =
    options.minUpstreamIntervalMs ?? MIN_UPSTREAM_INTERVAL_MS
  const cacheTtlMs = options.cacheTtlMs ?? RESPONSE_CACHE_TTL_MS

  let directoryCache: { expiresAt: number; value: SecCompanyTickerDirectory } | null =
    null
  const factsCache = new Map<
    string,
    { expiresAt: number; value: SecMultiCompanyFactsSnapshot }
  >()
  const submissionsCache = new Map<
    string,
    { expiresAt: number; value: SecCompanySubmissions }
  >()
  let directoryPending: Promise<SecCompanyTickerDirectory> | null = null
  const factsPending = new Map<string, Promise<SecMultiCompanyFactsSnapshot>>()
  const submissionsPending = new Map<string, Promise<SecCompanySubmissions>>()
  let nextRequestAt = 0
  let cooldownUntil = 0
  let requestQueue: Promise<void> = Promise.resolve()

  function checkCooldown(): void {
    const remainingMs = cooldownUntil - now()
    if (remainingMs > 0) {
      throw new SecMultiCompanyRateLimitError(Math.ceil(remainingMs / 1000))
    }
  }

  async function requestJson(url: string, userAgent: string): Promise<unknown> {
    if (!userAgent.trim()) throw new Error('SEC client is not configured.')
    checkCooldown()

    const task = requestQueue.then(async () => {
      checkCooldown()
      const waitMs = Math.max(0, nextRequestAt - now())
      if (waitMs > 0) await sleep(waitMs)
      checkCooldown()
      nextRequestAt = now() + minUpstreamIntervalMs

      const response = await fetchImpl(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': userAgent,
        },
        signal: AbortSignal.timeout(15_000),
      })

      if (response.status === 429) {
        const retryAfter = retryAfterSeconds(response.headers.get('Retry-After'), now())
        cooldownUntil = now() + retryAfter * 1000
        throw new SecMultiCompanyRateLimitError(retryAfter)
      }
      if (!response.ok) throw new Error('SEC request failed.')

      try {
        return (await response.json()) as unknown
      } catch {
        throw new Error('SEC returned invalid JSON.')
      }
    })

    requestQueue = task.then(
      () => undefined,
      () => undefined,
    )
    return task
  }

  async function loadTickerDirectory(
    userAgent: string,
  ): Promise<SecCompanyTickerDirectory> {
    checkCooldown()
    if (directoryCache && directoryCache.expiresAt > now()) {
      return directoryCache.value
    }
    if (directoryPending) return directoryPending

    directoryPending = requestJson(SEC_COMPANY_TICKERS_URL, userAgent)
      .then(parseSecCompanyTickerDirectory)
      .then((value) => {
        directoryCache = { value, expiresAt: now() + cacheTtlMs }
        return value
      })
      .finally(() => {
        directoryPending = null
      })
    return directoryPending
  }

  async function loadCompanyFacts(
    userAgent: string,
    cik: string,
  ): Promise<SecMultiCompanyFactsSnapshot> {
    const normalizedCik = normalizeCik(cik)
    if (!normalizedCik) throw new Error('Invalid CIK.')
    checkCooldown()
    const cached = factsCache.get(normalizedCik)
    if (cached && cached.expiresAt > now()) return cached.value
    const pending = factsPending.get(normalizedCik)
    if (pending) return pending

    const url = `${SEC_COMPANY_FACTS_BASE_URL}${normalizedCik}.json`
    const current = requestJson(url, userAgent)
      .then((value) => {
        if (!isFactsSnapshot(value) || normalizeCik(value.cik) !== normalizedCik) {
          throw new Error('SEC returned invalid company facts.')
        }
        factsCache.set(normalizedCik, {
          value,
          expiresAt: now() + cacheTtlMs,
        })
        if (factsCache.size > MAX_FACTS_CACHE_ENTRIES) {
          const oldest = factsCache.keys().next().value
          if (oldest) factsCache.delete(oldest)
        }
        return value
      })
      .finally(() => factsPending.delete(normalizedCik))
    factsPending.set(normalizedCik, current)
    return current
  }

  async function loadCompanySubmissions(
    userAgent: string,
    cik: string,
  ): Promise<SecCompanySubmissions> {
    const normalizedCik = normalizeCik(cik)
    if (!normalizedCik) throw new Error('Invalid CIK.')
    checkCooldown()
    const cached = submissionsCache.get(normalizedCik)
    if (cached && cached.expiresAt > now()) return cached.value
    const pending = submissionsPending.get(normalizedCik)
    if (pending) return pending

    const url = `${SEC_COMPANY_SUBMISSIONS_BASE_URL}${normalizedCik}.json`
    const current = requestJson(url, userAgent)
      .then((value) => parseSecCompanySubmissions(value, normalizedCik))
      .then((value) => {
        submissionsCache.set(normalizedCik, {
          value,
          expiresAt: now() + cacheTtlMs,
        })
        if (submissionsCache.size > MAX_FACTS_CACHE_ENTRIES) {
          const oldest = submissionsCache.keys().next().value
          if (oldest) submissionsCache.delete(oldest)
        }
        return value
      })
      .finally(() => submissionsPending.delete(normalizedCik))
    submissionsPending.set(normalizedCik, current)
    return current
  }

  return { loadTickerDirectory, loadCompanyFacts, loadCompanySubmissions }
}

const defaultClient = createCachedSecMultiCompanyClient()
export const loadSecCompanyTickerDirectory = defaultClient.loadTickerDirectory
export const loadSecCompanyFacts = defaultClient.loadCompanyFacts
export const loadSecCompanySubmissions = defaultClient.loadCompanySubmissions

interface FactCandidate {
  tag: string
  tagOrder: number
  fact: SecMultiCompanyFact
}

type IncomeMetric = 'revenue' | 'operatingIncome' | 'netIncome'

const INCOME_TAGS: Record<IncomeMetric, readonly string[]> = {
  revenue: [
    'RevenueFromContractWithCustomerExcludingAssessedTax',
    'Revenues',
    'SalesRevenueNet',
  ],
  operatingIncome: ['OperatingIncomeLoss', 'OperatingIncome'],
  // Use consolidated net income first, then the common-stockholder-specific tag.
  // ProfitLoss is excluded because some filers use it for income before attribution
  // to noncontrolling interests, which would silently overstate parent net income.
  netIncome: [
    'NetIncomeLoss',
    'NetIncomeLossAvailableToCommonStockholdersBasic',
  ],
}

function isAnnual10KFact(fact: SecMultiCompanyFact): boolean {
  if (
    (fact.form !== '10-K' && fact.form !== '10-K/A') ||
    !fact.start ||
    !/^\d{4}-\d{2}-\d{2}$/.test(fact.start) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(fact.end) ||
    !fact.filed ||
    !fact.accn ||
    !Number.isFinite(fact.val)
  ) {
    return false
  }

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
  metric: IncomeMetric,
): FactCandidate[] {
  const usGaap = snapshot.facts['us-gaap']
  if (!usGaap) return []

  return INCOME_TAGS[metric].flatMap((tag, tagOrder) =>
    (usGaap[tag]?.units?.USD ?? [])
      .filter(isAnnual10KFact)
      .map((fact) => ({ tag, tagOrder, fact })),
  )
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

function filingUrl(cik: string, accessionNumber: string): string {
  return `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accessionNumber.replaceAll('-', '')}/${accessionNumber}-index.html`
}

function valueForPeriod(
  candidates: FactCandidate[],
  periodEnd: string,
  cik: string,
): SecMultiCompanyValue {
  const candidate = latestFiledCandidate(candidates, periodEnd)
  if (!candidate || !candidate.fact.start) {
    return { value: null, unit: null, source: null }
  }

  const source: SecMultiCompanySource = {
    tag: candidate.tag,
    form: candidate.fact.form as '10-K' | '10-K/A',
    accessionNumber: candidate.fact.accn,
    filed: candidate.fact.filed,
    filingUrl: filingUrl(cik, candidate.fact.accn),
    periodStart: candidate.fact.start,
    periodEnd: candidate.fact.end,
  }
  return { value: candidate.fact.val, unit: 'USD', source }
}

function fiscalYearForPeriodEnd(periodEnd: string): number {
  return Number(periodEnd.slice(0, 4))
}

export function parseSecMultiCompanyIncomeStatement(
  snapshot: SecMultiCompanyFactsSnapshot,
  ticker: string,
  cik: string,
): SecMultiCompanyIncomeStatementResponse {
  const normalizedTicker = normalizeTicker(ticker)
  const normalizedCik = normalizeCik(cik)
  if (!normalizedTicker || !normalizedCik || normalizeCik(snapshot.cik) !== normalizedCik) {
    throw new Error('Company facts do not match the requested company.')
  }

  const candidates: Record<IncomeMetric, FactCandidate[]> = {
    revenue: candidatesForMetric(snapshot, 'revenue'),
    operatingIncome: candidatesForMetric(snapshot, 'operatingIncome'),
    netIncome: candidatesForMetric(snapshot, 'netIncome'),
  }
  const periodEnds = [...new Set(Object.values(candidates).flat().map(({ fact }) => fact.end))]
    .sort((left, right) => right.localeCompare(left))
    .slice(0, 5)
    .reverse()
  const years = periodEnds.map((periodEnd) => {
    const periodCandidate = Object.values(candidates)
      .map((metricCandidates) => latestFiledCandidate(metricCandidates, periodEnd))
      .find((candidate) => candidate?.fact.start)
    const periodStart = periodCandidate?.fact.start
    if (!periodStart) throw new Error('Annual SEC period is missing its start date.')

    return {
      fiscalYear: fiscalYearForPeriodEnd(periodEnd),
      periodEnd,
      revenue: valueForPeriod(candidates.revenue, periodEnd, normalizedCik),
      operatingIncome: valueForPeriod(
        candidates.operatingIncome,
        periodEnd,
        normalizedCik,
      ),
      netIncome: valueForPeriod(candidates.netIncome, periodEnd, normalizedCik),
    }
  })

  return {
    ticker: normalizedTicker,
    cik: normalizedCik,
    companyName: snapshot.entityName,
    years,
  }
}

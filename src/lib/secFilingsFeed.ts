import { normalizeTicker } from './secTickerLookup.js'
import type { SecFilingFeedItem } from '../types/secFilings.js'

export const SEC_SUBMISSIONS_BASE_URL = 'https://data.sec.gov/submissions/CIK'
export const SEC_RESEARCH_FILINGS_FORMS = [
  '10-K',
  '10-K/A',
  '10-Q',
  '10-Q/A',
  '8-K',
  '8-K/A',
  '4',
  '4/A',
] as const

export type SecResearchFilingForm = (typeof SEC_RESEARCH_FILINGS_FORMS)[number]

export const DEFAULT_RECENT_FILINGS_TICKERS = [
  'AAPL',
  'MSFT',
  'WMT',
  'NVDA',
  'JPM',
] as const
export const DEFAULT_TICKER_FILINGS_LIMIT = 20
export const MAX_TICKER_FILINGS_LIMIT = 100
export const MAX_RECENT_FILINGS_RESULTS = 100

const RESPONSE_CACHE_TTL_MS = 6 * 60 * 60 * 1000
const MIN_UPSTREAM_INTERVAL_MS = 1000
const DEFAULT_RETRY_AFTER_SECONDS = 5
const MAX_CACHE_ENTRIES = 50
const REQUIRED_RECENT_ARRAYS = [
  'accessionNumber',
  'filingDate',
  'form',
  'primaryDocument',
] as const
const RESEARCH_FORMS = new Set<string>(SEC_RESEARCH_FILINGS_FORMS)

export interface SecFilingsCompany {
  ticker: string
  cik: string
  companyName: string
}

export interface SecFilingsFeedClientOptions {
  fetchImpl?: typeof fetch
  now?: () => number
  sleep?: (milliseconds: number) => Promise<void>
  minUpstreamIntervalMs?: number
  cacheTtlMs?: number
}

export class SecFilingsFeedRateLimitError extends Error {
  readonly retryAfterSeconds: number

  constructor(retryAfterSeconds: number) {
    super('SEC rate limit reached.')
    this.name = 'SecFilingsFeedRateLimitError'
    this.retryAfterSeconds = retryAfterSeconds
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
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

function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false
  }

  const date = new Date(`${value}T00:00:00.000Z`)
  return (
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  )
}

function optionalText(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  return text.length > 0 ? text : null
}

function optionalStringArray(value: unknown): string[] | null {
  const values = Array.isArray(value) ? value : [value]
  const nonEmptyStrings = values.flatMap((item) => {
    const text = optionalText(item)
    return text ? [text] : []
  })
  return nonEmptyStrings.length > 0 ? nonEmptyStrings : null
}

function isSafePrimaryDocument(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 255) return false
  const segments = value.split('/')
  return (
    segments.length > 0 &&
    segments.every(
      (segment) =>
        segment !== '.' &&
        segment !== '..' &&
        /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(segment) &&
        !segment.includes('..'),
    )
  )
}

function isAccessionNumber(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{10}-\d{2}-\d{6}$/.test(value)
  )
}

function isSubmissionsResponseForCik(
  value: unknown,
  expectedCik: string,
): value is Record<string, unknown> & {
  filings: { recent: Record<string, unknown> }
} {
  if (
    !isRecord(value) ||
    normalizeCik(value.cik) !== expectedCik ||
    !isRecord(value.filings)
  ) {
    return false
  }

  const recent = value.filings.recent
  if (!isRecord(recent)) return false

  return REQUIRED_RECENT_ARRAYS.every((key) =>
    Array.isArray(recent[key]),
  )
}

function cikNumber(cik: string): string {
  const number = Number(cik)
  if (!Number.isSafeInteger(number) || number <= 0) {
    throw new Error('Invalid CIK.')
  }
  return String(number)
}

function buildFilingUrl(
  cik: string,
  accessionNumber: string,
  primaryDocument: string,
): string {
  const documentPath = primaryDocument
    .split('/')
    .map(encodeURIComponent)
    .join('/')
  return `https://www.sec.gov/Archives/edgar/data/${cikNumber(cik)}/${accessionNumber.replaceAll('-', '')}/${documentPath}`
}

export function parseSecSubmissionsFilings(
  input: unknown,
  company: SecFilingsCompany,
): SecFilingFeedItem[] {
  const ticker = normalizeTicker(company.ticker)
  const cik = normalizeCik(company.cik)
  const companyName =
    typeof company.companyName === 'string' ? company.companyName.trim() : ''
  if (
    !ticker ||
    !cik ||
    companyName.length === 0 ||
    !isSubmissionsResponseForCik(input, cik)
  ) {
    throw new Error('SEC returned invalid company submissions.')
  }

  const recent = input.filings.recent
  const accessions = recent.accessionNumber as unknown[]
  const filingDates = recent.filingDate as unknown[]
  const forms = recent.form as unknown[]
  const primaryDocuments = recent.primaryDocument as unknown[]
  const rows: SecFilingFeedItem[] = []

  for (let index = 0; index < accessions.length; index += 1) {
    const form = forms[index]
    const filingDate = filingDates[index]
    const accessionNumber = accessions[index]
    const primaryDocument = primaryDocuments[index]

    if (
      typeof form !== 'string' ||
      !RESEARCH_FORMS.has(form) ||
      !isCalendarDate(filingDate) ||
      !isAccessionNumber(accessionNumber) ||
      !isSafePrimaryDocument(primaryDocument)
    ) {
      continue
    }

    const reportDate = recent.reportDate
    const primaryDocDescription = recent.primaryDocDescription
    const items = recent.items
    const reportDateValue =
      Array.isArray(reportDate) && isCalendarDate(reportDate[index])
        ? reportDate[index]
        : null
    const primaryDocDescriptionValue =
      Array.isArray(primaryDocDescription)
        ? optionalText(primaryDocDescription[index])
        : null
    const itemsValue = Array.isArray(items)
      ? optionalStringArray(items[index])
      : null

    rows.push({
      ticker,
      cik,
      companyName,
      form,
      filingDate,
      reportDate: reportDateValue,
      primaryDocument,
      primaryDocDescription: primaryDocDescriptionValue,
      items: itemsValue,
      filingUrl: buildFilingUrl(cik, accessionNumber, primaryDocument),
      isInsiderForm: form === '4' || form === '4/A',
    })
  }

  return rows.sort(
    (left, right) =>
      right.filingDate.localeCompare(left.filingDate) ||
      right.filingUrl.localeCompare(left.filingUrl),
  )
}

export function filterSecFilings(
  filings: readonly SecFilingFeedItem[],
  options: { form?: SecResearchFilingForm; limit: number },
): SecFilingFeedItem[] {
  return filings
    .filter((filing) => !options.form || filing.form === options.form)
    .slice(0, options.limit)
}

function retryAfterSeconds(header: string | null, now: number): number {
  if (!header) return DEFAULT_RETRY_AFTER_SECONDS
  const seconds = Number(header)
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds)

  const retryAt = Date.parse(header)
  if (!Number.isFinite(retryAt)) return DEFAULT_RETRY_AFTER_SECONDS
  return Math.max(0, Math.ceil((retryAt - now) / 1000))
}

export function createCachedSecFilingsFeedClient(
  options: SecFilingsFeedClientOptions = {},
): (userAgent: string, cik: string) => Promise<unknown> {
  const fetchImpl = options.fetchImpl ?? fetch
  const now = options.now ?? Date.now
  const sleep =
    options.sleep ??
    ((milliseconds: number) =>
      new Promise<void>((resolve) => setTimeout(resolve, milliseconds)))
  const minUpstreamIntervalMs =
    options.minUpstreamIntervalMs ?? MIN_UPSTREAM_INTERVAL_MS
  const cacheTtlMs = options.cacheTtlMs ?? RESPONSE_CACHE_TTL_MS

  const cache = new Map<string, { expiresAt: number; value: unknown }>()
  const pending = new Map<string, Promise<unknown>>()
  let nextRequestAt = 0
  let cooldownUntil = 0
  let requestQueue: Promise<void> = Promise.resolve()

  function checkCooldown(): void {
    const remaining = cooldownUntil - now()
    if (remaining > 0) {
      throw new SecFilingsFeedRateLimitError(Math.ceil(remaining / 1000))
    }
  }

  async function requestSubmissions(
    userAgent: string,
    normalizedCik: string,
  ): Promise<unknown> {
    checkCooldown()
    const task = requestQueue.then(async () => {
      checkCooldown()
      const waitMs = Math.max(0, nextRequestAt - now())
      if (waitMs > 0) await sleep(waitMs)
      checkCooldown()
      nextRequestAt = now() + minUpstreamIntervalMs

      const response = await fetchImpl(
        `${SEC_SUBMISSIONS_BASE_URL}${normalizedCik}.json`,
        {
          headers: {
            Accept: 'application/json',
            'User-Agent': userAgent,
          },
          signal: AbortSignal.timeout(15_000),
        },
      )

      if (response.status === 429) {
        const retryAfter = retryAfterSeconds(
          response.headers.get('Retry-After'),
          now(),
        )
        cooldownUntil = now() + retryAfter * 1000
        throw new SecFilingsFeedRateLimitError(retryAfter)
      }
      if (!response.ok) throw new Error('SEC submissions request failed.')

      let payload: unknown
      try {
        payload = await response.json()
      } catch {
        throw new Error('SEC returned invalid submissions JSON.')
      }
      if (!isSubmissionsResponseForCik(payload, normalizedCik)) {
        throw new Error('SEC returned invalid company submissions.')
      }
      return payload
    })

    requestQueue = task.then(
      () => undefined,
      () => undefined,
    )
    return task
  }

  return async (userAgent: string, cik: string): Promise<unknown> => {
    const cleanUserAgent = userAgent.trim()
    if (!cleanUserAgent) {
      throw new Error('SEC_USER_AGENT is not configured.')
    }

    const normalizedCik = normalizeCik(cik)
    if (!normalizedCik) throw new Error('Invalid CIK.')
    checkCooldown()

    const cached = cache.get(normalizedCik)
    if (cached && cached.expiresAt > now()) return cached.value

    const currentPending = pending.get(normalizedCik)
    if (currentPending) return currentPending

    const current = requestSubmissions(cleanUserAgent, normalizedCik)
      .then((value) => {
        cache.set(normalizedCik, {
          value,
          expiresAt: now() + cacheTtlMs,
        })
        if (cache.size > MAX_CACHE_ENTRIES) {
          const oldest = cache.keys().next().value
          if (oldest) cache.delete(oldest)
        }
        return value
      })
      .finally(() => pending.delete(normalizedCik))
    pending.set(normalizedCik, current)
    return current
  }
}

const defaultLoadSubmissions = createCachedSecFilingsFeedClient()

export function loadSecFilingsSubmissions(
  userAgent: string,
  cik: string,
): Promise<unknown> {
  return defaultLoadSubmissions(userAgent, cik)
}

export function isSecResearchFilingForm(
  value: string,
): value is SecResearchFilingForm {
  return RESEARCH_FORMS.has(value)
}

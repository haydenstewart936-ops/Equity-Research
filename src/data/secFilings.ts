import { normalizeTicker } from '../lib/secTickerLookup'
import {
  formatSecDate,
  isNonEmptyString,
  isPlainObject,
  parseRetryAfterHeader,
  safeSecFilingUrl,
  SecFetchError,
  type FetchSecOptions,
} from './secIncomeStatement'

export interface FetchCompanyFilingsOptions extends FetchSecOptions {
  form?: string
  limit?: number
}

export interface FetchSecRecentFilingsOptions extends FetchSecOptions {
  scope?: 'tickers' | 'market'
}

export type SecFilingFilterTab = 'ALL' | '8-K' | '10-Q' | '10-K'

export interface SecRecentFiling {
  ticker: string
  cik: string
  companyName: string
  form: string
  filingDate: string
  reportDate: string | null
  primaryDocument: string
  primaryDocDescription: string | null
  items: string[] | null
  filingUrl: string
  isInsiderForm: boolean
}

export interface SecRecentFilingsResponse {
  filings: SecRecentFiling[]
}

export interface SplitSecFilings {
  corporateFilings: SecRecentFiling[]
  insiderFilings: SecRecentFiling[]
}

function normalizeOptionalString(value: unknown): string | null {
  return isNonEmptyString(value) ? value.trim() : null
}

function normalizeItems(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null
  const clean = value
    .filter((item): item is string => isNonEmptyString(item))
    .map((item) => item.trim())
  return clean.length > 0 ? clean : null
}

function parseSingleFiling(raw: unknown): SecRecentFiling | null {
  if (!isPlainObject(raw)) return null

  if (
    !isNonEmptyString(raw.ticker) ||
    !isNonEmptyString(raw.cik) ||
    !isNonEmptyString(raw.companyName) ||
    !isNonEmptyString(raw.form) ||
    !isNonEmptyString(raw.filingDate) ||
    !isNonEmptyString(raw.primaryDocument) ||
    !isNonEmptyString(raw.filingUrl) ||
    typeof raw.isInsiderForm !== 'boolean'
  ) {
    return null
  }

  const safeUrl = safeSecFilingUrl(raw.filingUrl)
  if (!safeUrl) return null

  return {
    ticker: raw.ticker.trim().toUpperCase(),
    cik: raw.cik.trim(),
    companyName: raw.companyName.trim(),
    form: raw.form.trim().toUpperCase(),
    filingDate: raw.filingDate.trim(),
    reportDate: normalizeOptionalString(raw.reportDate),
    primaryDocument: raw.primaryDocument.trim(),
    primaryDocDescription: normalizeOptionalString(raw.primaryDocDescription),
    items: normalizeItems(raw.items),
    filingUrl: safeUrl,
    isInsiderForm: raw.isInsiderForm,
  }
}

export function parseSecRecentFilingsResponse(
  data: unknown,
): SecRecentFilingsResponse | null {
  let rawList: unknown[] | null = null

  if (Array.isArray(data)) {
    rawList = data
  } else if (isPlainObject(data) && Array.isArray(data.filings)) {
    rawList = data.filings
  }

  if (rawList === null) return null

  const filings: SecRecentFiling[] = []
  for (const item of rawList) {
    const parsed = parseSingleFiling(item)
    if (parsed) filings.push(parsed)
  }

  return { filings }
}

function sortByFilingDateDesc(filings: SecRecentFiling[]): SecRecentFiling[] {
  return [...filings].sort(
    (left, right) =>
      right.filingDate.localeCompare(left.filingDate) ||
      left.ticker.localeCompare(right.ticker) ||
      left.form.localeCompare(right.form),
  )
}

export function splitRecentFilings(
  filings: ReadonlyArray<SecRecentFiling>,
): SplitSecFilings {
  const corporate: SecRecentFiling[] = []
  const insider: SecRecentFiling[] = []

  for (const filing of filings) {
    if (filing.isInsiderForm) {
      insider.push(filing)
    } else {
      corporate.push(filing)
    }
  }

  return {
    corporateFilings: sortByFilingDateDesc(corporate),
    insiderFilings: sortByFilingDateDesc(insider),
  }
}

export function matchesFilingFilter(
  filing: SecRecentFiling,
  filter: SecFilingFilterTab,
): boolean {
  if (filter === 'ALL') return true
  const form = filing.form.trim().toUpperCase()
  return form === filter || form.startsWith(`${filter}/`)
}

export function filterCorporateFilings(
  filings: ReadonlyArray<SecRecentFiling>,
  filter: SecFilingFilterTab,
): SecRecentFiling[] {
  return filings.filter((filing) => matchesFilingFilter(filing, filter))
}

export function formatFilingDateLabel(filingDate: string): string {
  const formatted = formatSecDate(filingDate)
  return formatted === 'Unavailable' ? filingDate : formatted
}

export function formatFilingSummary(filing: SecRecentFiling): string {
  if (filing.primaryDocDescription) {
    return filing.primaryDocDescription
  }
  if (filing.items && filing.items.length > 0) {
    return `Items ${filing.items.join(', ')}`
  }
  return filing.primaryDocument
}

async function readErrorMessage(response: Response): Promise<string | null> {
  try {
    const body = (await response.json()) as { error?: unknown }
    return typeof body.error === 'string' && body.error.trim()
      ? body.error.trim()
      : null
  } catch {
    return null
  }
}

async function fetchFilingsJson(
  endpoint: string,
  options: FetchSecOptions,
  feedLabel: string,
): Promise<SecRecentFilingsResponse> {
  const fetchImpl = options.fetchImpl ?? fetch
  let response: Response

  try {
    response = await fetchImpl(endpoint, {
      headers: { Accept: 'application/json' },
      signal: options.signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error
    }
    throw new SecFetchError(
      `Unable to reach the ${feedLabel} endpoint right now.`,
      'network',
    )
  }

  if (response.status === 429) {
    const retryAfterSeconds = parseRetryAfterHeader(
      response.headers.get('Retry-After'),
      options.nowMs,
    )
    const serverMessage = await readErrorMessage(response)
    throw new SecFetchError(
      serverMessage ?? 'SEC EDGAR rate limit reached. Try again shortly.',
      'rate-limit',
      { status: 429, retryAfterSeconds },
    )
  }

  if (!response.ok) {
    const serverMessage = await readErrorMessage(response)
    throw new SecFetchError(
      serverMessage ??
        (response.status === 404
          ? `The ${feedLabel} feed is not available on this server yet.`
          : `Unable to load ${feedLabel} (HTTP ${response.status}).`),
      'http',
      { status: response.status },
    )
  }

  let data: unknown
  try {
    data = await response.json()
  } catch {
    throw new SecFetchError(
      `Received an unexpected response instead of ${feedLabel} JSON.`,
      'invalid-response',
      { status: response.status },
    )
  }

  const parsed = parseSecRecentFilingsResponse(data)
  if (!parsed) {
    throw new SecFetchError(
      `The ${feedLabel} response did not match the expected format.`,
      'invalid-response',
      { status: response.status },
    )
  }

  return parsed
}

export async function fetchSecRecentFilings(
  options: FetchSecRecentFilingsOptions = {},
): Promise<SecRecentFilingsResponse> {
  const isMarketScope = options.scope === 'market'
  const endpoint = isMarketScope
    ? '/api/sec/recent-filings?scope=market'
    : '/api/sec/recent-filings'
  return fetchFilingsJson(
    endpoint,
    options,
    isMarketScope ? 'market SEC filings' : 'recent filings',
  )
}

export async function fetchCompanyFilings(
  ticker: string,
  options: FetchCompanyFilingsOptions = {},
): Promise<SecRecentFilingsResponse> {
  const normalized = normalizeTicker(ticker)
  if (!normalized) {
    throw new SecFetchError('Invalid ticker symbol.', 'http', { status: 400 })
  }

  const params = new URLSearchParams()
  const trimmedForm = options.form?.trim()
  if (trimmedForm) {
    params.set('form', trimmedForm)
  }
  if (
    options.limit !== undefined &&
    Number.isInteger(options.limit) &&
    options.limit > 0
  ) {
    params.set('limit', String(options.limit))
  }

  const query = params.toString()
  const basePath = `/api/sec/${encodeURIComponent(normalized)}/filings`
  const endpoint = query ? `${basePath}?${query}` : basePath

  return fetchFilingsJson(endpoint, options, `${normalized} filings`)
}

import { loadSecCompanyTickerDirectory } from './secMultiCompany.js'
import type { SecCompanyTickerDirectory } from './secMultiCompany.js'
import type { SecFilingFeedItem } from '../types/secFilings.js'

export const SEC_MARKET_FILINGS_URL =
  'https://www.sec.gov/cgi-bin/browse-edgar'
export const SEC_MARKET_FILING_FORMS = ['10-K', '10-Q', '8-K', '4'] as const

export type SecMarketFilingForm = (typeof SEC_MARKET_FILING_FORMS)[number]

export interface SecMarketFilingsLoadOptions {
  form?: SecMarketFilingForm
  knownOnly?: boolean
}

export interface SecMarketFilingsClientOptions {
  fetchImpl?: typeof fetch
  now?: () => number
  sleep?: (milliseconds: number) => Promise<void>
  minUpstreamIntervalMs?: number
  cacheTtlMs?: number
  maxCacheEntries?: number
  loadDirectory?: (
    userAgent: string,
  ) => Promise<SecCompanyTickerDirectory>
}

export class SecMarketFilingsRateLimitError extends Error {
  readonly retryAfterSeconds: number

  constructor(retryAfterSeconds: number) {
    super('SEC rate limit reached.')
    this.name = 'SecMarketFilingsRateLimitError'
    this.retryAfterSeconds = retryAfterSeconds
  }
}

const RESPONSE_CACHE_TTL_MS = 15 * 60 * 1000
const MIN_UPSTREAM_INTERVAL_MS = 1000
const DEFAULT_RETRY_AFTER_SECONDS = 5
const MAX_CACHE_ENTRIES = 20
const PARSED_FORMS = new Set<string>([
  '10-K',
  '10-K/A',
  '10-Q',
  '10-Q/A',
  '8-K',
  '8-K/A',
  '4',
  '4/A',
])

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function normalizeCik(value: unknown): string | null {
  const digits =
    typeof value === 'number' && Number.isSafeInteger(value) && value > 0
      ? String(value)
      : typeof value === 'string'
        ? value.trim()
        : ''
  if (!/^\d{1,10}$/.test(digits) || /^0+$/.test(digits)) return null
  return digits.padStart(10, '0')
}

function decodeXmlEntities(value: string): string {
  const namedEntities: Record<string, string> = {
    amp: '&',
    apos: "'",
    copy: '©',
    gt: '>',
    ldquo: '“',
    lsquo: '‘',
    lt: '<',
    mdash: '—',
    nbsp: ' ',
    ndash: '–',
    quot: '"',
    rdquo: '”',
    reg: '®',
    rsquo: '’',
    trade: '™',
  }

  return value.replace(
    /&(#(?:x[0-9a-f]+|\d+)|[a-z][a-z0-9]+);/gi,
    (match, entity: string) => {
      if (!entity.startsWith('#')) {
        return namedEntities[entity.toLowerCase()] ?? match
      }

      const numeric = entity.match(/^#(?:x([0-9a-f]+)|(\d+))$/i)
      if (!numeric) return match
      const codePoint = Number.parseInt(
        numeric[1] ?? numeric[2],
        numeric[1] ? 16 : 10,
      )
      if (
        !Number.isInteger(codePoint) ||
        codePoint <= 0 ||
        codePoint > 0x10ffff ||
        (codePoint >= 0xd800 && codePoint <= 0xdfff)
      ) {
        return match
      }
      return String.fromCodePoint(codePoint)
    },
  )
}

function tagContent(xml: string, tagName: string): string | null {
  const tag = new RegExp(
    `<(?:[A-Za-z0-9_.-]+:)?${tagName}\\b[^>]*>([\\s\\S]*?)<\\/(?:[A-Za-z0-9_.-]+:)?${tagName}\\s*>`,
    'i',
  )
  const match = xml.match(tag)
  return match ? decodeXmlEntities(match[1].trim()) : null
}

function attributeValue(tag: string, name: string): string | null {
  const attribute = new RegExp(
    `\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`,
    'i',
  )
  const match = tag.match(attribute)
  const value = match?.[1] ?? match?.[2]
  return value === undefined ? null : decodeXmlEntities(value.trim())
}

function hasDotSegments(path: string): boolean {
  let decodedPath = path
  for (let depth = 0; depth < 8; depth += 1) {
    if (
      decodedPath.includes('\\') ||
      decodedPath.split('/').some((segment) => segment === '.' || segment === '..')
    ) {
      return true
    }

    let nextPath: string
    try {
      nextPath = decodeURIComponent(decodedPath)
    } catch {
      return true
    }
    if (nextPath === decodedPath) return false
    decodedPath = nextPath
  }
  return true
}

export function safeSecArchiveUrl(value: string): string | null {
  const candidate = value.startsWith('/')
    ? `https://www.sec.gov${value}`
    : value
  const rawUrl = candidate.match(
    /^https:\/\/([^/?#]+)(\/[^?#]*)?(?:[?#][\s\S]*)?$/i,
  )
  if (!rawUrl) return null

  const authority = rawUrl[1]
  const rawPath = rawUrl[2] ?? '/'
  if (
    authority.includes('@') ||
    authority.includes(':') ||
    !rawPath.startsWith('/Archives/edgar/data/') ||
    hasDotSegments(rawPath)
  ) {
    return null
  }

  try {
    const url = new URL(candidate)
    if (
      url.protocol !== 'https:' ||
      (url.hostname !== 'www.sec.gov' && url.hostname !== 'sec.gov') ||
      url.username !== '' ||
      url.password !== '' ||
      url.port !== '' ||
      !url.pathname.startsWith('/Archives/edgar/data/') ||
      hasDotSegments(url.pathname)
    ) {
      return null
    }
    return url.toString()
  } catch {
    return null
  }
}

function filingForm(title: string, entry: string): string | null {
  const fromTitle = title.match(
    /^\s*(10-K\/A|10-Q\/A|8-K\/A|4\/A|10-K|10-Q|8-K|4)\s*-/i,
  )?.[1]
  if (fromTitle) return fromTitle.toUpperCase()

  const categories = [...entry.matchAll(/<(?:[\w.-]+:)?category\b[^>]*\/?>/gi)]
  for (const category of categories) {
    const term = attributeValue(category[0], 'term')
    if (term && PARSED_FORMS.has(term.toUpperCase())) {
      return term.toUpperCase()
    }
  }
  return null
}

function filingCompanyTitle(title: string): string {
  return title
    .replace(/^\s*(?:10-K\/A|10-Q\/A|8-K\/A|4\/A|10-K|10-Q|8-K|4)\s*-\s*/i, '')
    .replace(/\s*\(\s*(?:CIK\s*)?\d{1,10}\s*\)\s*(?:\(Filer\))?\s*$/i, '')
    .replace(/\s*\(Filer\)\s*$/i, '')
    .trim()
}

function cikFromTitle(title: string): string | null {
  const match = title.match(
    /\(\s*(?:CIK\s*)?(\d{1,10})\s*\)\s*(?:\(Filer\))?\s*$/i,
  )
  return match ? normalizeCik(match[1]) : null
}

function filingDateFromEntry(entry: string): string | null {
  const summaryDate = textFromSummary(entry).match(
    /filing\s+date\s*:?\s*(\d{4}-\d{2}-\d{2})/i,
  )?.[1]
  const dateValues = [
    summaryDate,
    tagContent(entry, 'filing-date'),
    tagContent(entry, 'filingDate'),
    tagContent(entry, 'updated'),
  ]

  for (const value of dateValues) {
    const date = value?.match(/^\s*(\d{4}-\d{2}-\d{2})/)?.[1]
    if (date && isCalendarDate(date)) return date
  }
  return null
}

function archiveLinkFromEntry(entry: string): string | null {
  const linkTags = [...entry.matchAll(/<(?:[\w.-]+:)?link\b[^>]*\/?>/gi)]
  for (const linkTag of linkTags) {
    const href = attributeValue(linkTag[0], 'href')
    if (!href) continue
    const safeUrl = safeSecArchiveUrl(href)
    if (safeUrl) return safeUrl
  }
  return null
}

function cikFromArchiveUrl(filingUrl: string): string | null {
  const match = new URL(filingUrl).pathname.match(
    /^\/Archives\/edgar\/data\/(\d{1,10})\//i,
  )
  return match ? normalizeCik(match[1]) : null
}

function textFromSummary(entry: string): string {
  const summary = tagContent(entry, 'summary') ?? ''
  return decodeXmlEntities(summary)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function parseSecMarketFilingsAtom(
  xml: string,
  directory: SecCompanyTickerDirectory,
  options: { knownOnly?: boolean } = {},
): SecFilingFeedItem[] {
  if (
    !/<(?:[\w.-]+:)?feed\b[^>]*>/i.test(xml) ||
    !/<\/(?:[\w.-]+:)?feed\s*>/i.test(xml)
  ) {
    throw new Error('SEC returned invalid Atom feed.')
  }

  const openingEntries = [...xml.matchAll(/<(?:[\w.-]+:)?entry\b/gi)].length
  const closingEntries = [...xml.matchAll(/<\/(?:[\w.-]+:)?entry\s*>/gi)].length
  if (openingEntries !== closingEntries) {
    throw new Error('SEC returned invalid Atom feed.')
  }

  const companyByCik = new Map<string, { ticker: string; title: string }>()
  for (const company of directory.companies) {
    const cik = normalizeCik(company.cik)
    if (cik && !companyByCik.has(cik)) {
      companyByCik.set(cik, { ticker: company.ticker, title: company.title })
    }
  }

  const entries = [
    ...xml.matchAll(/<(?:[\w.-]+:)?entry\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?entry\s*>/gi),
  ]
  const knownOnly = options.knownOnly ?? true
  const filings: SecFilingFeedItem[] = []

  for (const match of entries) {
    const entry = match[1]
    const title = tagContent(entry, 'title') ?? ''
    const form = filingForm(title, entry)
    const filingDate = filingDateFromEntry(entry)
    const filingUrl = archiveLinkFromEntry(entry)
    if (
      !form ||
      !PARSED_FORMS.has(form) ||
      !filingDate ||
      !filingUrl
    ) {
      continue
    }

    const titleCik = cikFromTitle(title)
    const urlCik = cikFromArchiveUrl(filingUrl)
    if (!urlCik || (titleCik && titleCik !== urlCik)) continue
    const cik = titleCik ?? urlCik
    const company = companyByCik.get(cik)
    if (knownOnly && !company) continue

    const parsedCompanyName = filingCompanyTitle(title)
    const companyName = company?.title || parsedCompanyName
    if (!companyName) continue

    const primaryDocument =
      new URL(filingUrl).pathname.split('/').pop() ?? 'index.htm'
    filings.push({
      ticker: company?.ticker ?? '',
      cik,
      companyName,
      form,
      filingDate,
      reportDate: null,
      primaryDocument,
      primaryDocDescription: null,
      items: null,
      filingUrl,
      isInsiderForm: form === '4' || form === '4/A',
    })
  }

  return filings.sort(
    (left, right) =>
      right.filingDate.localeCompare(left.filingDate) ||
      right.filingUrl.localeCompare(left.filingUrl),
  )
}

function retryAfterSeconds(header: string | null, now: number): number {
  if (!header) return DEFAULT_RETRY_AFTER_SECONDS
  const seconds = Number(header)
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds)

  const retryAt = Date.parse(header)
  if (!Number.isFinite(retryAt)) return DEFAULT_RETRY_AFTER_SECONDS
  return Math.max(0, Math.ceil((retryAt - now) / 1000))
}

export function createCachedSecMarketFilingsClient(
  options: SecMarketFilingsClientOptions = {},
): (
  userAgent: string,
  loadOptions?: SecMarketFilingsLoadOptions,
) => Promise<SecFilingFeedItem[]> {
  const fetchImpl = options.fetchImpl ?? fetch
  const now = options.now ?? Date.now
  const sleep =
    options.sleep ??
    ((milliseconds: number) =>
      new Promise<void>((resolve) => setTimeout(resolve, milliseconds)))
  const minUpstreamIntervalMs =
    options.minUpstreamIntervalMs ?? MIN_UPSTREAM_INTERVAL_MS
  const cacheTtlMs = options.cacheTtlMs ?? RESPONSE_CACHE_TTL_MS
  const maxCacheEntries = options.maxCacheEntries ?? MAX_CACHE_ENTRIES
  const loadDirectory =
    options.loadDirectory ?? loadSecCompanyTickerDirectory

  const cache = new Map<
    string,
    { expiresAt: number; value: SecFilingFeedItem[] }
  >()
  const pending = new Map<string, Promise<SecFilingFeedItem[]>>()
  let directoryPending: Promise<SecCompanyTickerDirectory> | null = null
  let nextRequestAt = 0
  let cooldownUntil = 0
  let requestQueue: Promise<void> = Promise.resolve()

  function checkCooldown(): void {
    const remaining = cooldownUntil - now()
    if (remaining > 0) {
      throw new SecMarketFilingsRateLimitError(Math.ceil(remaining / 1000))
    }
  }

  async function loadDirectoryOnce(
    userAgent: string,
  ): Promise<SecCompanyTickerDirectory> {
    if (directoryPending) return directoryPending
    directoryPending = loadDirectory(userAgent).finally(() => {
      directoryPending = null
    })
    return directoryPending
  }

  async function requestAtomFeed(
    userAgent: string,
    form: SecMarketFilingForm,
  ): Promise<string> {
    checkCooldown()
    const task = requestQueue.then(async () => {
      checkCooldown()
      const waitMs = Math.max(0, nextRequestAt - now())
      if (waitMs > 0) await sleep(waitMs)
      checkCooldown()
      nextRequestAt = now() + minUpstreamIntervalMs

      const url = new URL(SEC_MARKET_FILINGS_URL)
      url.search = new URLSearchParams({
        action: 'getcurrent',
        type: form,
        owner: 'include',
        count: '40',
        output: 'atom',
      }).toString()

      let response: Response
      try {
        response = await fetchImpl(url.toString(), {
          headers: {
            Accept: 'application/atom+xml, application/xml, text/xml',
            'User-Agent': userAgent,
          },
          signal: AbortSignal.timeout(15_000),
        })
      } catch {
        throw new Error('SEC market filings request failed.')
      }

      if (response.status === 429) {
        const retryAfter = retryAfterSeconds(
          response.headers.get('Retry-After'),
          now(),
        )
        cooldownUntil = now() + retryAfter * 1000
        throw new SecMarketFilingsRateLimitError(retryAfter)
      }
      if (!response.ok) {
        throw new Error(
          `SEC market filings request failed (HTTP ${response.status}).`,
        )
      }

      try {
        return await response.text()
      } catch {
        throw new Error('SEC returned invalid Atom feed.')
      }
    })

    requestQueue = task.then(
      () => undefined,
      () => undefined,
    )
    return task
  }

  async function loadForm(
    userAgent: string,
    form: SecMarketFilingForm,
    knownOnly: boolean,
  ): Promise<SecFilingFeedItem[]> {
    checkCooldown()
    const cacheKey = `${form}:${knownOnly}`
    const cached = cache.get(cacheKey)
    if (cached && cached.expiresAt > now()) return cached.value
    if (cached) cache.delete(cacheKey)

    const inFlight = pending.get(cacheKey)
    if (inFlight) return inFlight

    const current = (async () => {
      const directory = await loadDirectoryOnce(userAgent)
      const xml = await requestAtomFeed(userAgent, form)
      const filings = parseSecMarketFilingsAtom(xml, directory, { knownOnly })
      cache.set(cacheKey, {
        value: filings,
        expiresAt: now() + cacheTtlMs,
      })
      while (cache.size > maxCacheEntries) {
        const oldest = cache.keys().next().value
        if (oldest === undefined) break
        cache.delete(oldest)
      }
      return filings
    })().finally(() => pending.delete(cacheKey))
    pending.set(cacheKey, current)
    return current
  }

  return async (
    rawUserAgent: string,
    loadOptions: SecMarketFilingsLoadOptions = {},
  ): Promise<SecFilingFeedItem[]> => {
    const userAgent = rawUserAgent.trim()
    if (!userAgent) throw new Error('SEC_USER_AGENT is not configured.')
    checkCooldown()

    const knownOnly = loadOptions.knownOnly ?? true
    const forms = loadOptions.form
      ? [loadOptions.form]
      : [...SEC_MARKET_FILING_FORMS]
    const feeds = await Promise.all(
      forms.map((form) =>
        loadForm(userAgent, form, knownOnly),
      ),
    )
    const filingsByUrl = new Map<string, SecFilingFeedItem>()
    for (const filing of feeds.flat()) {
      if (!filingsByUrl.has(filing.filingUrl)) {
        filingsByUrl.set(filing.filingUrl, filing)
      }
    }
    const sortedFilings = [...filingsByUrl.values()].sort(
      (left, right) =>
        right.filingDate.localeCompare(left.filingDate) ||
        right.filingUrl.localeCompare(left.filingUrl),
    )
    return loadOptions.form
      ? sortedFilings.filter((filing) => filing.form === loadOptions.form)
      : sortedFilings
  }
}

const defaultLoadMarketFilings = createCachedSecMarketFilingsClient()

export function loadSecMarketFilings(
  userAgent: string,
  options?: SecMarketFilingsLoadOptions,
): Promise<SecFilingFeedItem[]> {
  return defaultLoadMarketFilings(userAgent, options)
}

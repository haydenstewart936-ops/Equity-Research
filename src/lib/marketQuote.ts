import { normalizeTicker } from './secTickerLookup.js'
import type { MarketQuoteResponse } from '../types/marketQuote.js'

export const FINNHUB_QUOTE_URL = 'https://finnhub.io/api/v1/quote'

const DEFAULT_CACHE_TTL_MS = 60_000
const DEFAULT_RETRY_AFTER_SECONDS = 5
const MAX_CACHE_ENTRIES = 100

export interface MarketQuoteClientOptions {
  fetchImpl?: typeof fetch
  now?: () => number
  cacheTtlMs?: number
  maxCacheEntries?: number
}

export class MarketQuoteRateLimitError extends Error {
  readonly retryAfterSeconds: number

  constructor(retryAfterSeconds: number) {
    super('Market quote provider rate limit reached.')
    this.name = 'MarketQuoteRateLimitError'
    this.retryAfterSeconds = retryAfterSeconds
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export function parseFinnhubQuote(
  input: unknown,
  rawTicker: unknown,
): MarketQuoteResponse | null {
  const ticker = normalizeTicker(rawTicker)
  if (!ticker) throw new Error('Invalid ticker.')
  if (!isRecord(input)) {
    throw new Error('Finnhub returned invalid quote data.')
  }

  const price = finiteNumber(input.c)
  const timestamp = finiteNumber(input.t)
  if (price === null || price <= 0 || timestamp === null || timestamp <= 0) {
    return null
  }

  const date = new Date(timestamp * 1000)
  if (!Number.isFinite(date.getTime())) return null

  return {
    ticker,
    price,
    change: finiteNumber(input.d),
    changePercent: finiteNumber(input.dp),
    previousClose: finiteNumber(input.pc),
    high: finiteNumber(input.h),
    low: finiteNumber(input.l),
    open: finiteNumber(input.o),
    asOf: date.toISOString(),
    source: 'finnhub',
  }
}

function parseRetryAfter(header: string | null, now: number): number {
  if (!header) return DEFAULT_RETRY_AFTER_SECONDS

  const seconds = Number(header)
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds)

  const retryAt = Date.parse(header)
  if (!Number.isFinite(retryAt)) return DEFAULT_RETRY_AFTER_SECONDS
  return Math.max(0, Math.ceil((retryAt - now) / 1000))
}

export function createCachedMarketQuoteClient(
  options: MarketQuoteClientOptions = {},
): (apiKey: string, ticker: string) => Promise<MarketQuoteResponse | null> {
  const fetchImpl = options.fetchImpl ?? fetch
  const now = options.now ?? Date.now
  const cacheTtlMs = options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS
  const maxCacheEntries = options.maxCacheEntries ?? MAX_CACHE_ENTRIES

  const cache = new Map<
    string,
    { expiresAt: number; value: MarketQuoteResponse | null }
  >()
  const pending = new Map<
    string,
    Promise<MarketQuoteResponse | null>
  >()
  let cooldownUntil = 0

  function checkCooldown(): void {
    const remaining = cooldownUntil - now()
    if (remaining > 0) {
      throw new MarketQuoteRateLimitError(Math.ceil(remaining / 1000))
    }
  }

  async function requestQuote(
    apiKey: string,
    ticker: string,
  ): Promise<MarketQuoteResponse | null> {
    let response: Response
    try {
      response = await fetchImpl(
        `${FINNHUB_QUOTE_URL}?symbol=${encodeURIComponent(ticker)}`,
        {
          headers: {
            Accept: 'application/json',
            'X-Finnhub-Token': apiKey,
          },
          signal: AbortSignal.timeout(10_000),
        },
      )
    } catch {
      throw new Error('Finnhub quote request failed.')
    }

    if (response.status === 429) {
      const retryAfterSeconds = parseRetryAfter(
        response.headers.get('Retry-After'),
        now(),
      )
      cooldownUntil = now() + retryAfterSeconds * 1000
      throw new MarketQuoteRateLimitError(retryAfterSeconds)
    }
    if (!response.ok) throw new Error('Finnhub quote request failed.')

    let payload: unknown
    try {
      payload = await response.json()
    } catch {
      throw new Error('Finnhub returned invalid quote JSON.')
    }

    return parseFinnhubQuote(payload, ticker)
  }

  return async (
    rawApiKey: string,
    rawTicker: string,
  ): Promise<MarketQuoteResponse | null> => {
    const apiKey = rawApiKey.trim()
    if (!apiKey) throw new Error('Finnhub API key is not configured.')

    const ticker = normalizeTicker(rawTicker)
    if (!ticker) throw new Error('Invalid ticker.')

    const cached = cache.get(ticker)
    if (cached && cached.expiresAt > now()) return cached.value
    if (cached) cache.delete(ticker)

    const currentPending = pending.get(ticker)
    if (currentPending) return currentPending

    checkCooldown()

    const current = requestQuote(apiKey, ticker)
      .then((value) => {
        cache.set(ticker, {
          value,
          expiresAt: now() + cacheTtlMs,
        })
        while (cache.size > maxCacheEntries) {
          const oldest = cache.keys().next().value
          if (oldest === undefined) break
          cache.delete(oldest)
        }
        return value
      })
      .finally(() => pending.delete(ticker))

    pending.set(ticker, current)
    return current
  }
}

const defaultLoadMarketQuote = createCachedMarketQuoteClient()

export function loadMarketQuote(
  apiKey: string,
  ticker: string,
): Promise<MarketQuoteResponse | null> {
  return defaultLoadMarketQuote(apiKey, ticker)
}

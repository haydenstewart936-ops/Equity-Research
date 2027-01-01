import { normalizeTicker } from '../lib/secTickerLookup'
import type { MarketQuoteResponse } from '../types/marketQuote'
import {
  isNonEmptyString,
  isPlainObject,
  parseRetryAfterHeader,
} from './secIncomeStatement'

export type MarketQuoteErrorKind =
  | 'unconfigured'
  | 'not-found'
  | 'rate-limit'
  | 'http'
  | 'network'
  | 'invalid'

export class MarketQuoteFetchError extends Error {
  readonly kind: MarketQuoteErrorKind
  readonly status: number | null
  readonly retryAfterSeconds: number | null

  constructor(
    message: string,
    kind: MarketQuoteErrorKind,
    options: { status?: number | null; retryAfterSeconds?: number | null } = {},
  ) {
    super(message)
    this.name = 'MarketQuoteFetchError'
    this.kind = kind
    this.status = options.status ?? null
    this.retryAfterSeconds = options.retryAfterSeconds ?? null
  }
}

export interface FetchMarketQuoteOptions {
  fetchImpl?: typeof fetch
  signal?: AbortSignal
  nowMs?: number
}

export interface TrailingPeResult {
  value: number | null
  status: 'ok' | 'N/M' | 'N/A'
}

function parseOptionalFiniteNumber(
  value: unknown,
): { valid: true; value: number | null } | { valid: false } {
  if (value === null || value === undefined) {
    return { valid: true, value: null }
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return { valid: false }
  }
  return { valid: true, value: value === 0 ? 0 : value }
}

export function parseMarketQuoteResponse(
  data: unknown,
): MarketQuoteResponse | null {
  if (!isPlainObject(data)) return null
  if (!isNonEmptyString(data.ticker) || !isNonEmptyString(data.asOf)) {
    return null
  }
  if (
    typeof data.price !== 'number' ||
    !Number.isFinite(data.price) ||
    data.price <= 0
  ) {
    return null
  }
  if (data.source !== 'finnhub') {
    return null
  }

  const change = parseOptionalFiniteNumber(data.change)
  const changePercent = parseOptionalFiniteNumber(data.changePercent)
  const previousClose = parseOptionalFiniteNumber(data.previousClose)
  const high = parseOptionalFiniteNumber(data.high)
  const low = parseOptionalFiniteNumber(data.low)
  const open = parseOptionalFiniteNumber(data.open)

  if (
    !change.valid ||
    !changePercent.valid ||
    !previousClose.valid ||
    !high.valid ||
    !low.valid ||
    !open.valid
  ) {
    return null
  }

  return {
    ticker: data.ticker.trim().toUpperCase(),
    price: data.price,
    change: change.value,
    changePercent: changePercent.value,
    previousClose: previousClose.value,
    high: high.value,
    low: low.value,
    open: open.value,
    asOf: data.asOf.trim(),
    source: 'finnhub',
  }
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

export async function fetchMarketQuote(
  ticker: string,
  options: FetchMarketQuoteOptions = {},
): Promise<MarketQuoteResponse> {
  const normalized = normalizeTicker(ticker)
  if (!normalized) {
    throw new MarketQuoteFetchError('Invalid ticker symbol.', 'http', {
      status: 400,
    })
  }

  const fetchImpl = options.fetchImpl ?? fetch
  const endpoint = `/api/market/quote?ticker=${encodeURIComponent(normalized)}`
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
    throw new MarketQuoteFetchError(
      'Unable to reach the market quote endpoint right now.',
      'network',
    )
  }

  if (response.status === 503) {
    const serverMessage = await readErrorMessage(response)
    throw new MarketQuoteFetchError(
      serverMessage ?? 'Market quotes are not configured on this server.',
      'unconfigured',
      { status: 503 },
    )
  }

  if (response.status === 404) {
    const serverMessage = await readErrorMessage(response)
    throw new MarketQuoteFetchError(
      serverMessage ?? `No live market quote was found for ${normalized}.`,
      'not-found',
      { status: 404 },
    )
  }

  if (response.status === 429) {
    const retryAfterSeconds = parseRetryAfterHeader(
      response.headers.get('Retry-After'),
      options.nowMs,
    )
    const serverMessage = await readErrorMessage(response)
    throw new MarketQuoteFetchError(
      serverMessage ?? 'Market quote rate limit reached. Try again shortly.',
      'rate-limit',
      { status: 429, retryAfterSeconds },
    )
  }

  if (!response.ok) {
    const serverMessage = await readErrorMessage(response)
    throw new MarketQuoteFetchError(
      serverMessage ?? `Unable to load market quote (HTTP ${response.status}).`,
      'http',
      { status: response.status },
    )
  }

  let data: unknown
  try {
    data = await response.json()
  } catch {
    throw new MarketQuoteFetchError(
      'Received an unexpected response instead of market quote JSON.',
      'invalid',
      { status: response.status },
    )
  }

  const parsed = parseMarketQuoteResponse(data)
  if (!parsed) {
    throw new MarketQuoteFetchError(
      'The market quote response did not match the expected format.',
      'invalid',
      { status: response.status },
    )
  }

  return parsed
}

export function calculateMarketCap(
  price: number | null | undefined,
  dilutedShares: number | null | undefined,
): number | null {
  if (
    price === null ||
    price === undefined ||
    dilutedShares === null ||
    dilutedShares === undefined ||
    !Number.isFinite(price) ||
    !Number.isFinite(dilutedShares) ||
    price <= 0 ||
    dilutedShares <= 0
  ) {
    return null
  }
  return price * dilutedShares
}

export function calculateTrailingEps(
  netIncomeUsd: number | null | undefined,
  dilutedShares: number | null | undefined,
): number | null {
  if (
    netIncomeUsd === null ||
    netIncomeUsd === undefined ||
    dilutedShares === null ||
    dilutedShares === undefined ||
    !Number.isFinite(netIncomeUsd) ||
    !Number.isFinite(dilutedShares) ||
    dilutedShares <= 0
  ) {
    return null
  }
  return netIncomeUsd / dilutedShares
}

export function calculateTrailingPe(
  marketCapUsd: number | null | undefined,
  netIncomeUsd: number | null | undefined,
): TrailingPeResult {
  if (
    marketCapUsd === null ||
    marketCapUsd === undefined ||
    netIncomeUsd === null ||
    netIncomeUsd === undefined ||
    !Number.isFinite(marketCapUsd) ||
    !Number.isFinite(netIncomeUsd) ||
    marketCapUsd <= 0
  ) {
    return { value: null, status: 'N/A' }
  }

  if (netIncomeUsd <= 0) {
    return { value: null, status: 'N/M' }
  }

  return { value: marketCapUsd / netIncomeUsd, status: 'ok' }
}

const priceFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const ratioFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

export function formatQuotePrice(price: number | null | undefined): string {
  if (price === null || price === undefined || !Number.isFinite(price)) {
    return 'Unavailable'
  }
  return `$${priceFormatter.format(price)}`
}

export function formatQuoteChange(
  change: number | null | undefined,
  changePercent: number | null | undefined,
): string {
  if (
    change === null ||
    change === undefined ||
    !Number.isFinite(change)
  ) {
    return 'Unavailable'
  }

  const sign = change > 0 ? '+' : change < 0 ? '-' : ''
  const absDollar = priceFormatter.format(Math.abs(change))

  if (
    changePercent === null ||
    changePercent === undefined ||
    !Number.isFinite(changePercent)
  ) {
    return `${sign}$${absDollar}`
  }

  const pctSign = changePercent > 0 ? '+' : changePercent < 0 ? '-' : ''
  const absPct = priceFormatter.format(Math.abs(changePercent))
  return `${sign}$${absDollar} (${pctSign}${absPct}%)`
}

export function formatMarketCap(marketCapUsd: number | null | undefined): string {
  if (
    marketCapUsd === null ||
    marketCapUsd === undefined ||
    !Number.isFinite(marketCapUsd) ||
    marketCapUsd <= 0
  ) {
    return 'Unavailable'
  }

  if (marketCapUsd >= 1_000_000_000_000) {
    return `$${priceFormatter.format(marketCapUsd / 1_000_000_000_000)}T`
  }
  if (marketCapUsd >= 1_000_000_000) {
    return `$${priceFormatter.format(marketCapUsd / 1_000_000_000)}B`
  }
  return `$${priceFormatter.format(marketCapUsd / 1_000_000)}M`
}

export function formatTrailingPe(result: TrailingPeResult): string {
  if (result.status === 'N/M') return 'Not meaningful'
  if (result.status === 'N/A' || result.value === null) return 'Unavailable'
  return `${ratioFormatter.format(result.value)}x`
}

export function formatQuoteAsOf(asOf: string): string {
  const date = new Date(asOf)
  if (!Number.isFinite(date.getTime())) return asOf
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

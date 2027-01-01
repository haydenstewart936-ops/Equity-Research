import { describe, expect, it, vi } from 'vitest'
import {
  calculateMarketCap,
  calculateTrailingEps,
  calculateTrailingPe,
  fetchMarketQuote,
  formatMarketCap,
  formatQuoteChange,
  formatQuotePrice,
  formatTrailingPe,
  MarketQuoteFetchError,
  parseMarketQuoteResponse,
} from './marketQuote'

function makeQuote(overrides: Record<string, unknown> = {}) {
  return {
    ticker: 'aapl',
    price: 230.5,
    change: 2.25,
    changePercent: 0.99,
    previousClose: 228.25,
    high: 232.0,
    low: 227.5,
    open: 229.0,
    asOf: '2027-01-01T15:59:00.000Z',
    source: 'finnhub',
    ...overrides,
  }
}

describe('parseMarketQuoteResponse', () => {
  it('parses valid Finnhub quote payloads and normalizes ticker', () => {
    const parsed = parseMarketQuoteResponse(makeQuote())
    expect(parsed).toEqual({
      ticker: 'AAPL',
      price: 230.5,
      change: 2.25,
      changePercent: 0.99,
      previousClose: 228.25,
      high: 232.0,
      low: 227.5,
      open: 229.0,
      asOf: '2027-01-01T15:59:00.000Z',
      source: 'finnhub',
    })
  })

  it('normalizes missing optional numeric fields to null and rejects invalid shapes', () => {
    const minimal = parseMarketQuoteResponse({
      ticker: 'MSFT',
      price: 420,
      asOf: '2027-01-01T16:00:00.000Z',
      source: 'finnhub',
    })
    expect(minimal?.change).toBeNull()
    expect(minimal?.changePercent).toBeNull()
    expect(minimal?.open).toBeNull()

    expect(parseMarketQuoteResponse(makeQuote({ price: 0 }))).toBeNull()
    expect(parseMarketQuoteResponse(makeQuote({ price: -10 }))).toBeNull()
    expect(parseMarketQuoteResponse(makeQuote({ asOf: '' }))).toBeNull()
    expect(parseMarketQuoteResponse(makeQuote({ source: 'other' }))).toBeNull()
    expect(parseMarketQuoteResponse(makeQuote({ change: 'bad' }))).toBeNull()
    expect(parseMarketQuoteResponse(null)).toBeNull()
  })
})

describe('fetchMarketQuote', () => {
  it('fetches normalized ticker and returns parsed quote on 200', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(makeQuote({ ticker: 'BRK.B' })), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    const quote = await fetchMarketQuote(' brk.b ', { fetchImpl })
    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/market/quote?ticker=BRK.B',
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    )
    expect(quote.ticker).toBe('BRK.B')
  })

  it('maps 503, 404, 429, malformed JSON, invalid shape, and network failures to typed errors', async () => {
    const unconfigured = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ error: 'Not configured' }), { status: 503 }),
    )
    await expect(
      fetchMarketQuote('AAPL', { fetchImpl: unconfigured }),
    ).rejects.toMatchObject({ kind: 'unconfigured', status: 503 })

    const notFound = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('', { status: 404 }))
    await expect(
      fetchMarketQuote('ZZZZ', { fetchImpl: notFound }),
    ).rejects.toMatchObject({ kind: 'not-found', status: 404 })

    const rateLimited = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ error: 'Slow down' }), {
        status: 429,
        headers: { 'Retry-After': '15' },
      }),
    )
    try {
      await fetchMarketQuote('AAPL', { fetchImpl: rateLimited })
      expect.unreachable('Expected 429 error')
    } catch (error) {
      expect(error).toBeInstanceOf(MarketQuoteFetchError)
      const qErr = error as MarketQuoteFetchError
      expect(qErr.kind).toBe('rate-limit')
      expect(qErr.status).toBe(429)
      expect(qErr.retryAfterSeconds).toBe(15)
    }

    const badJson = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('<html>err</html>', { status: 200 }))
    await expect(
      fetchMarketQuote('AAPL', { fetchImpl: badJson }),
    ).rejects.toMatchObject({ kind: 'invalid' })

    const badShape = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ price: -1 }), { status: 200 }),
    )
    await expect(
      fetchMarketQuote('AAPL', { fetchImpl: badShape }),
    ).rejects.toMatchObject({ kind: 'invalid' })

    const offline = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new TypeError('offline'))
    await expect(
      fetchMarketQuote('AAPL', { fetchImpl: offline }),
    ).rejects.toMatchObject({ kind: 'network' })
  })
})

describe('market cap, EPS, and trailing P/E helpers', () => {
  it('computes hand-checked market cap, EPS, and positive trailing P/E', () => {
    const marketCap = calculateMarketCap(200, 15_000_000_000)
    expect(marketCap).toBe(3_000_000_000_000)
    expect(formatMarketCap(marketCap)).toBe('$3.00T')

    const eps = calculateTrailingEps(100_000_000_000, 15_000_000_000)
    expect(eps).toBeCloseTo(6.6667, 4)

    const pe = calculateTrailingPe(marketCap, 100_000_000_000)
    expect(pe).toEqual({ value: 30, status: 'ok' })
    expect(formatTrailingPe(pe)).toBe('30.0x')
  })

  it('returns N/M for zero or negative earnings and N/A for missing inputs', () => {
    expect(calculateTrailingPe(500_000_000_000, 0)).toEqual({
      value: null,
      status: 'N/M',
    })
    expect(calculateTrailingPe(500_000_000_000, -10_000_000)).toEqual({
      value: null,
      status: 'N/M',
    })
    expect(formatTrailingPe({ value: null, status: 'N/M' })).toBe(
      'Not meaningful',
    )

    expect(calculateTrailingPe(null, 100_000_000)).toEqual({
      value: null,
      status: 'N/A',
    })
    expect(calculateTrailingPe(500_000_000_000, null)).toEqual({
      value: null,
      status: 'N/A',
    })
    expect(formatTrailingPe({ value: null, status: 'N/A' })).toBe(
      'Unavailable',
    )

    expect(calculateMarketCap(200, null)).toBeNull()
    expect(calculateMarketCap(0, 1_000_000)).toBeNull()
    expect(formatMarketCap(412_300_000_000)).toBe('$412.30B')
    expect(formatMarketCap(850_000_000)).toBe('$850.00M')
    expect(formatQuotePrice(230.5)).toBe('$230.50')
    expect(formatQuoteChange(2.25, 0.99)).toBe('+$2.25 (+0.99%)')
    expect(formatQuoteChange(-1.5, -0.65)).toBe('-$1.50 (-0.65%)')
    expect(formatQuoteChange(null, null)).toBe('Unavailable')
  })
})

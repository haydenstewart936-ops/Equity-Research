import { describe, expect, it, vi } from 'vitest'
import {
  createCachedMarketQuoteClient,
  MarketQuoteRateLimitError,
  parseFinnhubQuote,
} from './marketQuote'

const finnhubQuote = {
  c: 189.25,
  d: 1.5,
  dp: 0.8,
  h: 190,
  l: 187,
  o: 188,
  pc: 187.75,
  t: 1_767_225_600,
}

describe('parseFinnhubQuote', () => {
  it('normalizes the ticker and parses a valid Finnhub quote', () => {
    expect(parseFinnhubQuote(finnhubQuote, 'brk.b')).toEqual({
      ticker: 'BRK.B',
      price: 189.25,
      change: 1.5,
      changePercent: 0.8,
      previousClose: 187.75,
      high: 190,
      low: 187,
      open: 188,
      asOf: '2026-01-01T00:00:00.000Z',
      source: 'finnhub',
    })
  })

  it('returns not found for a zero, missing, or invalid current quote or timestamp', () => {
    expect(parseFinnhubQuote({ ...finnhubQuote, c: 0 }, 'AAPL')).toBeNull()
    expect(parseFinnhubQuote({ t: finnhubQuote.t }, 'AAPL')).toBeNull()
    expect(parseFinnhubQuote({ c: finnhubQuote.c }, 'AAPL')).toBeNull()
    expect(parseFinnhubQuote({ ...finnhubQuote, c: Number.NaN }, 'AAPL')).toBeNull()
  })

  it('keeps missing and non-finite optional quote fields null', () => {
    expect(
      parseFinnhubQuote(
        {
          c: 189.25,
          t: finnhubQuote.t,
          d: Number.POSITIVE_INFINITY,
          pc: '187.75',
        },
        'AAPL',
      ),
    ).toMatchObject({
      price: 189.25,
      change: null,
      changePercent: null,
      previousClose: null,
      high: null,
      low: null,
      open: null,
    })
  })

  it('rejects invalid provider data and invalid tickers cleanly', () => {
    expect(() => parseFinnhubQuote(null, 'AAPL')).toThrow(
      'Finnhub returned invalid quote data.',
    )
    expect(() => parseFinnhubQuote(finnhubQuote, 'bad/ticker')).toThrow(
      'Invalid ticker.',
    )
  })
})

describe('createCachedMarketQuoteClient', () => {
  it('uses the token header and timeout signal, coalesces requests, and expires cache entries', async () => {
    let now = 1_000
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => Response.json(finnhubQuote))
    const load = createCachedMarketQuoteClient({
      fetchImpl,
      now: () => now,
    })

    const [first, concurrent] = await Promise.all([
      load('private-token', 'brk.b'),
      load('private-token', 'BRK.B'),
    ])

    expect(first).toEqual(concurrent)
    expect(fetchImpl).toHaveBeenCalledOnce()
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://finnhub.io/api/v1/quote?symbol=BRK.B',
      expect.objectContaining({
        headers: {
          Accept: 'application/json',
          'X-Finnhub-Token': 'private-token',
        },
        signal: expect.any(AbortSignal),
      }),
    )
    expect(String(fetchImpl.mock.calls[0][0])).not.toContain('private-token')

    await load('private-token', 'BRK.B')
    expect(fetchImpl).toHaveBeenCalledOnce()

    now += 60_000
    await load('private-token', 'BRK.B')
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('keeps the cache bounded', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => Response.json(finnhubQuote))
    const load = createCachedMarketQuoteClient({
      fetchImpl,
      maxCacheEntries: 1,
    })

    await load('private-token', 'AAPL')
    await load('private-token', 'MSFT')
    await load('private-token', 'AAPL')

    expect(fetchImpl).toHaveBeenCalledTimes(3)
  })

  it('fails fast during the 429 cooldown and respects Retry-After', async () => {
    let now = 10_000
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(null, {
          status: 429,
          headers: { 'Retry-After': '12' },
        }),
      )
      .mockImplementationOnce(async () => Response.json(finnhubQuote))
    const load = createCachedMarketQuoteClient({
      fetchImpl,
      now: () => now,
    })

    await expect(load('private-token', 'AAPL')).rejects.toMatchObject({
      name: 'MarketQuoteRateLimitError',
      retryAfterSeconds: 12,
    })
    await expect(load('private-token', 'AAPL')).rejects.toBeInstanceOf(
      MarketQuoteRateLimitError,
    )
    expect(fetchImpl).toHaveBeenCalledOnce()

    now += 12_000
    await expect(load('private-token', 'AAPL')).resolves.toMatchObject({
      ticker: 'AAPL',
    })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('sanitizes network and malformed JSON errors', async () => {
    const secret = 'do-not-leak-token'
    const networkFailure = createCachedMarketQuoteClient({
      fetchImpl: vi.fn<typeof fetch>().mockRejectedValue(new Error(secret)),
    })
    const invalidJson = createCachedMarketQuoteClient({
      fetchImpl: vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response('{bad json')),
    })

    await expect(
      networkFailure(secret, 'AAPL'),
    ).rejects.toThrow('Finnhub quote request failed.')
    await expect(
      networkFailure(secret, 'AAPL'),
    ).rejects.not.toThrow(secret)
    await expect(
      invalidJson(secret, 'AAPL'),
    ).rejects.toThrow('Finnhub returned invalid quote JSON.')
  })
})

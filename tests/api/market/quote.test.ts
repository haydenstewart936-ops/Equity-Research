import { afterEach, describe, expect, it, vi } from 'vitest'

const finnhubToken = 'test-secret-finnhub-token'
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

async function importHandler(fetchImpl: typeof fetch) {
  vi.resetModules()
  vi.stubGlobal('fetch', fetchImpl)
  return (await import('../../../api/market/quote')).default
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('GET /api/market/quote', () => {
  it('returns a normalized quote with browser and CDN cache headers', async () => {
    vi.stubEnv('FINNHUB_API_KEY', ` ${finnhubToken} `)
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => Response.json(finnhubQuote))
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(
      new Request('http://localhost/api/market/quote?ticker=brk.b'),
    )

    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=0')
    expect(response.headers.get('Vercel-CDN-Cache-Control')).toBe(
      'max-age=60, stale-while-revalidate=300',
    )
    expect(await response.json()).toMatchObject({
      ticker: 'BRK.B',
      price: 189.25,
      source: 'finnhub',
      asOf: '2026-01-01T00:00:00.000Z',
    })
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://finnhub.io/api/v1/quote?symbol=BRK.B',
      expect.objectContaining({
        headers: expect.objectContaining({
          'X-Finnhub-Token': finnhubToken,
        }),
      }),
    )
    expect(String(fetchImpl.mock.calls[0][0])).not.toContain(finnhubToken)
  })

  it('returns 400 for missing, repeated, or invalid tickers without fetching', async () => {
    const fetchImpl = vi.fn<typeof fetch>()
    const handler = await importHandler(fetchImpl)
    const missing = await handler.fetch(
      new Request('http://localhost/api/market/quote'),
    )
    const repeated = await handler.fetch(
      new Request(
        'http://localhost/api/market/quote?ticker=AAPL&ticker=MSFT',
      ),
    )
    const invalid = await handler.fetch(
      new Request('http://localhost/api/market/quote?ticker=bad%2Fticker'),
    )

    expect(missing.status).toBe(400)
    expect(repeated.status).toBe(400)
    expect(invalid.status).toBe(400)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('returns 503 without contacting Finnhub when the API key is missing', async () => {
    vi.stubEnv('FINNHUB_API_KEY', '  ')
    const fetchImpl = vi.fn<typeof fetch>()
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(
      new Request('http://localhost/api/market/quote?ticker=AAPL'),
    )

    expect(response.status).toBe(503)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(await response.json()).toEqual({
      error: 'Market quotes are not configured on this server.',
    })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('returns 404 when Finnhub reports no current quote', async () => {
    vi.stubEnv('FINNHUB_API_KEY', finnhubToken)
    const handler = await importHandler(
      vi.fn<typeof fetch>().mockImplementation(async () =>
        Response.json({ c: 0, t: finnhubQuote.t }),
      ),
    )
    const response = await handler.fetch(
      new Request('http://localhost/api/market/quote?ticker=AAPL'),
    )

    expect(response.status).toBe(404)
  })

  it('returns 405 with Allow: GET for other methods', async () => {
    const fetchImpl = vi.fn<typeof fetch>()
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(
      new Request('http://localhost/api/market/quote?ticker=AAPL', {
        method: 'POST',
      }),
    )

    expect(response.status).toBe(405)
    expect(response.headers.get('Allow')).toBe('GET')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('returns 429 with Retry-After when Finnhub rate-limits the request', async () => {
    vi.stubEnv('FINNHUB_API_KEY', finnhubToken)
    const handler = await importHandler(
      vi.fn<typeof fetch>().mockResolvedValue(
        new Response(null, {
          status: 429,
          headers: { 'Retry-After': '17' },
        }),
      ),
    )
    const response = await handler.fetch(
      new Request('http://localhost/api/market/quote?ticker=AAPL'),
    )

    expect(response.status).toBe(429)
    expect(response.headers.get('Retry-After')).toBe('17')
    expect(await response.text()).not.toContain(finnhubToken)
  })

  it('returns sanitized 502 errors without exposing the API key', async () => {
    vi.stubEnv('FINNHUB_API_KEY', finnhubToken)
    const handler = await importHandler(
      vi.fn<typeof fetch>().mockRejectedValue(new Error(finnhubToken)),
    )
    const response = await handler.fetch(
      new Request('http://localhost/api/market/quote?ticker=AAPL'),
    )

    expect(response.status).toBe(502)
    expect(await response.text()).not.toContain(finnhubToken)
  })
})

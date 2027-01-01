import { afterEach, describe, expect, it, vi } from 'vitest'
import { secFetchFor } from './fixtures'

async function importHandler(fetchImpl: typeof fetch) {
  vi.resetModules()
  vi.stubGlobal('fetch', fetchImpl)
  return (await import('../../../api/sec/search')).default
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('GET /api/sec/search', () => {
  it('returns up to 10 normalized ticker matches with one-day CDN cache', async () => {
    vi.stubEnv('SEC_USER_AGENT', 'Equity Research test test@example.com')
    const handler = await importHandler(secFetchFor())
    const response = await handler.fetch(
      new Request('http://localhost/api/sec/search?q=walmart'),
    )

    expect(response.status).toBe(200)
    expect(response.headers.get('Vercel-CDN-Cache-Control')).toContain(
      'max-age=86400',
    )
    expect(await response.json()).toEqual([
      { ticker: 'WMT', cik: '0000104169', title: 'Walmart Inc.' },
    ])
  })

  it.each([
    ['missing', 'http://localhost/api/sec/search'],
    ['empty', 'http://localhost/api/sec/search?q=%20%20'],
    ['overly long', `http://localhost/api/sec/search?q=${'a'.repeat(101)}`],
  ])('rejects %s query with 400', async (_label, url) => {
    vi.stubEnv('SEC_USER_AGENT', 'Equity Research test test@example.com')
    const fetchImpl = vi.fn<typeof fetch>()
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(new Request(url))

    expect(response.status).toBe(400)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('returns 405 for non-GET requests without fetching SEC data', async () => {
    vi.stubEnv('SEC_USER_AGENT', 'Equity Research test test@example.com')
    const fetchImpl = vi.fn<typeof fetch>()
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(
      new Request('http://localhost/api/sec/search?q=WMT', { method: 'POST' }),
    )

    expect(response.status).toBe(405)
    expect(response.headers.get('Allow')).toBe('GET')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('returns a generic 502 without leaking the server user agent', async () => {
    const userAgent = 'private test agent'
    vi.stubEnv('SEC_USER_AGENT', userAgent)
    const fetchImpl = vi.fn<typeof fetch>().mockRejectedValue(new Error(userAgent))
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(
      new Request('http://localhost/api/sec/search?q=WMT'),
    )

    expect(response.status).toBe(502)
    expect(await response.text()).not.toContain(userAgent)
  })

  it('returns 429 with Retry-After when SEC throttles the directory request', async () => {
    vi.stubEnv('SEC_USER_AGENT', 'Equity Research test test@example.com')
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(null, { status: 429, headers: { 'Retry-After': '42' } }),
    )
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(
      new Request('http://localhost/api/sec/search?q=WMT'),
    )

    expect(response.status).toBe(429)
    expect(response.headers.get('Retry-After')).toBe('42')
  })
})

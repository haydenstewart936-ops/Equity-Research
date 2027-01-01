import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  companyTickersResponse,
  secFetchFor,
} from './fixtures'

async function importHandler(fetchImpl: typeof fetch) {
  vi.resetModules()
  vi.stubGlobal('fetch', fetchImpl)
  return (await import('../../../api/sec/[ticker]/income-statement')).default
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('GET /api/sec/:ticker/income-statement', () => {
  it('returns five annual statement periods for a known ticker', async () => {
    vi.stubEnv('SEC_USER_AGENT', 'Equity Research test test@example.com')
    const calls: string[] = []
    const handler = await importHandler(secFetchFor('WMT', calls))
    const response = await handler.fetch(
      new Request('http://localhost/api/sec/wmt/income-statement'),
    )
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(response.headers.get('Vercel-CDN-Cache-Control')).toContain(
      'max-age=86400',
    )
    expect(body.ticker).toBe('WMT')
    expect(body.cik).toBe('0000104169')
    expect(body.years).toHaveLength(5)
    expect(body.years.at(-1)).toMatchObject({
      fiscalYear: 2025,
      periodEnd: '2026-01-31',
      revenue: { value: 706_413_000_000, unit: 'USD' },
      operatingIncome: { value: 29_825_000_000, unit: 'USD' },
      netIncome: { value: 21_893_000_000, unit: 'USD' },
    })
    expect(calls).toHaveLength(2)
    expect(calls[1]).toContain('CIK0000104169.json')
  })

  it('returns 400 for invalid tickers and 404 for unknown valid tickers', async () => {
    vi.stubEnv('SEC_USER_AGENT', 'Equity Research test test@example.com')
    const fetchImpl = secFetchFor()
    const handler = await importHandler(fetchImpl)
    const invalid = await handler.fetch(
      new Request('http://localhost/api/sec/%2E%2E%2Fbad/income-statement'),
    )
    const missing = await handler.fetch(
      new Request('http://localhost/api/sec/ZZZZZZ/income-statement'),
    )

    expect(invalid.status).toBe(400)
    expect(missing.status).toBe(404)
    expect(vi.mocked(fetchImpl)).toHaveBeenCalledTimes(1)
  })

  it('returns 405 before any upstream request', async () => {
    vi.stubEnv('SEC_USER_AGENT', 'Equity Research test test@example.com')
    const fetchImpl = vi.fn<typeof fetch>()
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(
      new Request('http://localhost/api/sec/WMT/income-statement', {
        method: 'POST',
      }),
    )

    expect(response.status).toBe(405)
    expect(response.headers.get('Allow')).toBe('GET')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('returns 500 when SEC_USER_AGENT is missing', async () => {
    vi.stubEnv('SEC_USER_AGENT', '')
    const fetchImpl = vi.fn<typeof fetch>()
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(
      new Request('http://localhost/api/sec/WMT/income-statement'),
    )

    expect(response.status).toBe(500)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('returns a generic 429 without leaking SEC_USER_AGENT', async () => {
    const userAgent = 'private test agent'
    vi.stubEnv('SEC_USER_AGENT', userAgent)
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(companyTickersResponse())
      .mockResolvedValueOnce(
        new Response(null, { status: 429, headers: { 'Retry-After': '17' } }),
      )
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(
      new Request('http://localhost/api/sec/WMT/income-statement'),
    )

    expect(response.status).toBe(429)
    expect(response.headers.get('Retry-After')).toBe('17')
    expect(await response.text()).not.toContain(userAgent)
  })

  it('returns 502 for a failed CompanyFacts response', async () => {
    vi.stubEnv('SEC_USER_AGENT', 'Equity Research test test@example.com')
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(companyTickersResponse())
      .mockRejectedValueOnce(new Error('upstream unavailable'))
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(
      new Request('http://localhost/api/sec/WMT/income-statement'),
    )

    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({
      error: 'Unable to load SEC income statement data.',
    })
  })
})

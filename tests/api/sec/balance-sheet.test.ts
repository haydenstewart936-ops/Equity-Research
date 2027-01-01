import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  secStatementsFetch,
  statementsTestUserAgent,
} from './multi-company-statements-fixtures'

async function importHandler(fetchImpl: typeof fetch) {
  vi.resetModules()
  vi.stubGlobal('fetch', fetchImpl)
  return (await import('../../../api/sec/[ticker]/balance-sheet')).default
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('GET /api/sec/:ticker/balance-sheet', () => {
  it('returns balance sheet periods with one-day CDN caching', async () => {
    vi.stubEnv('SEC_USER_AGENT', statementsTestUserAgent)
    const handler = await importHandler(secStatementsFetch('WMT'))
    const response = await handler.fetch(
      new Request('http://localhost/api/sec/WMT/balance-sheet'),
    )
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(response.headers.get('Vercel-CDN-Cache-Control')).toContain(
      'max-age=86400',
    )
    expect(body).toMatchObject({
      ticker: 'WMT',
      cik: '0000104169',
      companyName: 'Walmart Inc.',
    })
    expect(body.years).toHaveLength(2)
    expect(body.years.at(-1)).toMatchObject({
      fiscalYear: 2026,
      periodEnd: '2026-01-31',
      totalAssets: { value: 270_000_000_000, unit: 'USD' },
    })
  })

  it('returns 400 for invalid tickers and 404 for unknown tickers', async () => {
    vi.stubEnv('SEC_USER_AGENT', statementsTestUserAgent)
    const fetchImpl = secStatementsFetch()
    const handler = await importHandler(fetchImpl)
    const invalid = await handler.fetch(
      new Request('http://localhost/api/sec/%2E%2E%2Fbad/balance-sheet'),
    )
    const missing = await handler.fetch(
      new Request('http://localhost/api/sec/ZZZZZZ/balance-sheet'),
    )

    expect(invalid.status).toBe(400)
    expect(missing.status).toBe(404)
  })

  it('returns 405 before fetching SEC data', async () => {
    vi.stubEnv('SEC_USER_AGENT', statementsTestUserAgent)
    const fetchImpl = secStatementsFetch()
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(
      new Request('http://localhost/api/sec/WMT/balance-sheet', {
        method: 'POST',
      }),
    )

    expect(response.status).toBe(405)
    expect(response.headers.get('Allow')).toBe('GET')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('returns 500 when SEC_USER_AGENT is missing', async () => {
    vi.stubEnv('SEC_USER_AGENT', '')
    const fetchImpl = secStatementsFetch()
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(
      new Request('http://localhost/api/sec/WMT/balance-sheet'),
    )

    expect(response.status).toBe(500)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('returns 429 with Retry-After without exposing SEC_USER_AGENT', async () => {
    vi.stubEnv('SEC_USER_AGENT', statementsTestUserAgent)
    const handler = await importHandler(
      secStatementsFetch(
        'WMT',
        () =>
          new Response(null, {
            status: 429,
            headers: { 'Retry-After': '17' },
          }),
      ),
    )
    const response = await handler.fetch(
      new Request('http://localhost/api/sec/WMT/balance-sheet'),
    )

    expect(response.status).toBe(429)
    expect(response.headers.get('Retry-After')).toBe('17')
    expect(await response.text()).not.toContain(statementsTestUserAgent)
  })

  it('returns 502 for an upstream Company Facts failure', async () => {
    vi.stubEnv('SEC_USER_AGENT', statementsTestUserAgent)
    const handler = await importHandler(
      secStatementsFetch('WMT', () => {
        throw new Error('upstream unavailable')
      }),
    )
    const response = await handler.fetch(
      new Request('http://localhost/api/sec/WMT/balance-sheet'),
    )

    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({
      error: 'Unable to load SEC balance sheet data.',
    })
  })
})

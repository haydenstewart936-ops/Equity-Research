import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  secStatementsFetch,
  statementsTestUserAgent,
} from './multi-company-statements-fixtures'

async function importHandler(fetchImpl: typeof fetch) {
  vi.resetModules()
  vi.stubGlobal('fetch', fetchImpl)
  return (await import('../../../api/sec/[ticker]/valuation-inputs')).default
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('GET /api/sec/:ticker/valuation-inputs', () => {
  it('returns latest annual DCF inputs with a one-day CDN cache', async () => {
    vi.stubEnv('SEC_USER_AGENT', statementsTestUserAgent)
    const handler = await importHandler(secStatementsFetch('MSFT'))
    const response = await handler.fetch(
      new Request('http://localhost/api/sec/MSFT/valuation-inputs'),
    )
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(response.headers.get('Vercel-CDN-Cache-Control')).toContain(
      'max-age=86400',
    )
    expect(body).toMatchObject({
      ticker: 'MSFT',
      fiscalYear: 2026,
      periodEnd: '2026-06-30',
      industry: {
        sicCode: '3571',
        sicDescription: 'Electronic Computers',
        dcfEligibility: 'eligible',
      },
      revenue: { value: 300_000_000_000, unit: 'USD' },
      incomeBeforeTaxes: { value: 125_000_000_000, unit: 'USD' },
      incomeTaxExpense: { value: 15_000_000_000, unit: 'USD' },
      noncurrentMarketableSecurities: {
        value: 35_000_000_000,
        unit: 'USD',
      },
      capitalExpenditures: { value: -30_000_000_000, unit: 'USD' },
      dilutedShares: { value: 7_400_000_000, unit: 'shares' },
      sharesOutstanding: { value: null, unit: null, source: null },
    })
  })

  it('keeps DEI shares outstanding separate from diluted shares', async () => {
    vi.stubEnv('SEC_USER_AGENT', statementsTestUserAgent)
    const handler = await importHandler(secStatementsFetch('WMT'))
    const response = await handler.fetch(
      new Request('http://localhost/api/sec/WMT/valuation-inputs'),
    )
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.dilutedShares).toEqual({
      value: null,
      unit: null,
      source: null,
    })
    expect(body.sharesOutstanding).toMatchObject({
      value: 7_900_000_000,
      unit: 'shares',
      source: {
        tag: 'dei:EntityCommonStockSharesOutstanding',
        periodEnd: '2026-01-31',
      },
    })
  })

  it('returns 400 for invalid tickers and 404 for unknown tickers', async () => {
    vi.stubEnv('SEC_USER_AGENT', statementsTestUserAgent)
    const handler = await importHandler(secStatementsFetch())
    const invalid = await handler.fetch(
      new Request('http://localhost/api/sec/%2E%2E%2Fbad/valuation-inputs'),
    )
    const missing = await handler.fetch(
      new Request('http://localhost/api/sec/ZZZZZZ/valuation-inputs'),
    )

    expect(invalid.status).toBe(400)
    expect(missing.status).toBe(404)
  })

  it('returns 405 before fetching SEC data', async () => {
    vi.stubEnv('SEC_USER_AGENT', statementsTestUserAgent)
    const fetchImpl = secStatementsFetch()
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(
      new Request('http://localhost/api/sec/WMT/valuation-inputs', {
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
      new Request('http://localhost/api/sec/WMT/valuation-inputs'),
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
      new Request('http://localhost/api/sec/WMT/valuation-inputs'),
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
      new Request('http://localhost/api/sec/WMT/valuation-inputs'),
    )

    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({
      error: 'Unable to load SEC valuation inputs.',
    })
  })
})

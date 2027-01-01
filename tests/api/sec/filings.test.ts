import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  filingsTestUserAgent,
  secFilingsFetch,
} from './filings-fixtures'

async function importHandler(fetchImpl: typeof fetch) {
  vi.resetModules()
  vi.stubGlobal('fetch', fetchImpl)
  return (await import('../../../api/sec/[ticker]/filings')).default
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('GET /api/sec/:ticker/filings', () => {
  it('returns sorted filings filtered by form and capped by limit', async () => {
    vi.stubEnv('SEC_USER_AGENT', filingsTestUserAgent)
    const handler = await importHandler(secFilingsFetch())
    const response = await handler.fetch(
      new Request(
        'http://localhost/api/sec/wmt/filings?form=4&limit=1',
      ),
    )
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(response.headers.get('Vercel-CDN-Cache-Control')).toContain(
      'max-age=1800',
    )
    expect(body.filings).toHaveLength(1)
    expect(body.filings[0]).toMatchObject({
      ticker: 'WMT',
      cik: '0000104169',
      companyName: 'Walmart Inc.',
      form: '4',
      isInsiderForm: true,
      items: null,
      filingUrl:
        'https://www.sec.gov/Archives/edgar/data/104169/000010416926000053/xslF345X05/wmt-20260309.xml',
    })
  })

  it('returns all listed 8-K item codes as a string array', async () => {
    vi.stubEnv('SEC_USER_AGENT', filingsTestUserAgent)
    const handler = await importHandler(secFilingsFetch())
    const response = await handler.fetch(
      new Request(
        'http://localhost/api/sec/WMT/filings?form=8-K&limit=1',
      ),
    )
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.filings[0].items).toEqual(['2.02', '9.01'])
  })

  it('allows the Vercel ticker query parameter and still validates other filters', async () => {
    vi.stubEnv('SEC_USER_AGENT', filingsTestUserAgent)
    const fetchImpl = secFilingsFetch()
    const handler = await importHandler(fetchImpl)
    const injectedTicker = await handler.fetch(
      new Request('http://localhost/api/sec/AAPL/filings?ticker=AAPL'),
    )
    const injectedTickerWithFilters = await handler.fetch(
      new Request(
        'http://localhost/api/sec/AAPL/filings?ticker=AAPL&form=10-K&limit=5',
      ),
    )
    const invalidForm = await handler.fetch(
      new Request(
        'http://localhost/api/sec/AAPL/filings?ticker=AAPL&form=invalid',
      ),
    )
    const invalidLimit = await handler.fetch(
      new Request(
        'http://localhost/api/sec/AAPL/filings?ticker=AAPL&limit=invalid',
      ),
    )
    const unknownParameter = await handler.fetch(
      new Request(
        'http://localhost/api/sec/AAPL/filings?ticker=AAPL&unexpected=value',
      ),
    )

    expect(injectedTicker.status).toBe(200)
    expect(injectedTickerWithFilters.status).toBe(200)
    expect(invalidForm.status).toBe(400)
    expect(invalidLimit.status).toBe(400)
    expect(unknownParameter.status).toBe(400)
    expect(fetchImpl).toHaveBeenCalled()
  })

  it('returns 400 for malformed tickers, unsupported forms, and invalid limits', async () => {
    vi.stubEnv('SEC_USER_AGENT', filingsTestUserAgent)
    const fetchImpl = secFilingsFetch()
    const handler = await importHandler(fetchImpl)
    const invalidTicker = await handler.fetch(
      new Request('http://localhost/api/sec/%2E%2E%2Fbad/filings'),
    )
    const invalidForm = await handler.fetch(
      new Request('http://localhost/api/sec/WMT/filings?form=S-8'),
    )
    const invalidLimit = await handler.fetch(
      new Request('http://localhost/api/sec/WMT/filings?limit=101'),
    )

    expect(invalidTicker.status).toBe(400)
    expect(invalidForm.status).toBe(400)
    expect(invalidLimit.status).toBe(400)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('returns 404 for tickers absent from the SEC directory', async () => {
    vi.stubEnv('SEC_USER_AGENT', filingsTestUserAgent)
    const handler = await importHandler(secFilingsFetch())
    const response = await handler.fetch(
      new Request('http://localhost/api/sec/ZZZZZZ/filings'),
    )

    expect(response.status).toBe(404)
  })

  it('returns 405, 500, and 502 errors without exposing SEC_USER_AGENT', async () => {
    const userAgent = 'private filings user agent'
    vi.stubEnv('SEC_USER_AGENT', userAgent)
    const fetchImpl = secFilingsFetch()
    const handler = await importHandler(fetchImpl)
    const methodNotAllowed = await handler.fetch(
      new Request('http://localhost/api/sec/WMT/filings', {
        method: 'POST',
      }),
    )
    expect(methodNotAllowed.status).toBe(405)
    expect(methodNotAllowed.headers.get('Allow')).toBe('GET')
    expect(fetchImpl).not.toHaveBeenCalled()

    vi.stubEnv('SEC_USER_AGENT', '')
    const missingAgentHandler = await importHandler(fetchImpl)
    const missingAgent = await missingAgentHandler.fetch(
      new Request('http://localhost/api/sec/WMT/filings'),
    )
    expect(missingAgent.status).toBe(500)
    expect(fetchImpl).not.toHaveBeenCalled()

    vi.stubEnv('SEC_USER_AGENT', userAgent)
    const failingHandler = await importHandler(
      secFilingsFetch({
        submissionResponse: () => {
          throw new Error(userAgent)
        },
      }),
    )
    const upstreamFailure = await failingHandler.fetch(
      new Request('http://localhost/api/sec/WMT/filings'),
    )
    expect(upstreamFailure.status).toBe(502)
    expect(await upstreamFailure.text()).not.toContain(userAgent)
  })

  it('returns 429 with Retry-After while keeping the user agent private', async () => {
    vi.stubEnv('SEC_USER_AGENT', filingsTestUserAgent)
    const handler = await importHandler(
      secFilingsFetch({
        submissionResponse: () =>
          new Response(null, {
            status: 429,
            headers: { 'Retry-After': '23' },
          }),
      }),
    )
    const response = await handler.fetch(
      new Request('http://localhost/api/sec/WMT/filings'),
    )

    expect(response.status).toBe(429)
    expect(response.headers.get('Retry-After')).toBe('23')
    expect(await response.text()).not.toContain(filingsTestUserAgent)
  })
})

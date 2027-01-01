import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  filingsTestUserAgent,
  secFilingsFetch,
} from './filings-fixtures'

async function importHandler(fetchImpl: typeof fetch) {
  vi.resetModules()
  vi.stubGlobal('fetch', fetchImpl)
  return (await import('../../../api/sec/recent-filings')).default
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('GET /api/sec/recent-filings', () => {
  it('returns a combined newest-first feed for requested tickers', async () => {
    vi.stubEnv('SEC_USER_AGENT', filingsTestUserAgent)
    const calls: string[] = []
    const handler = await importHandler(secFilingsFetch({ calls }))
    const response = await handler.fetch(
      new Request('http://localhost/api/sec/recent-filings?tickers=WMT'),
    )
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(response.headers.get('Vercel-CDN-Cache-Control')).toBe(
      'max-age=1800, stale-while-revalidate=86400',
    )
    expect(body.filings[0].filingDate).toBe('2026-03-13')
    expect(body.filings.every((filing: { ticker: string }) => filing.ticker === 'WMT')).toBe(true)
    expect(
      body.filings.find((filing: { form: string }) => filing.form === '8-K')
        .items,
    ).toEqual(['2.02', '9.01'])
    expect(calls).toHaveLength(2)
  })

  it('defaults to the five featured tickers and caps the combined response', async () => {
    vi.useFakeTimers()
    vi.stubEnv('SEC_USER_AGENT', filingsTestUserAgent)
    const handler = await importHandler(secFilingsFetch())
    const responsePromise = handler.fetch(
      new Request('http://localhost/api/sec/recent-filings'),
    )
    await vi.runAllTimersAsync()
    const response = await responsePromise
    const body = await response.json()
    const tickers = new Set(
      body.filings.map((filing: { ticker: string }) => filing.ticker),
    )

    expect(response.status).toBe(200)
    expect([...tickers].sort()).toEqual(['AAPL', 'JPM', 'MSFT', 'NVDA', 'WMT'])
    expect(body.filings.length).toBeLessThanOrEqual(100)
  })

  it('returns 400 for invalid, duplicate, or over-limit ticker lists', async () => {
    vi.stubEnv('SEC_USER_AGENT', filingsTestUserAgent)
    const fetchImpl = secFilingsFetch()
    const handler = await importHandler(fetchImpl)
    const invalid = await handler.fetch(
      new Request('http://localhost/api/sec/recent-filings?tickers=bad%2Fvalue'),
    )
    const duplicate = await handler.fetch(
      new Request('http://localhost/api/sec/recent-filings?tickers=WMT%2Cwmt'),
    )
    const tooMany = await handler.fetch(
      new Request(
        'http://localhost/api/sec/recent-filings?tickers=AAPL%2CMSFT%2CWMT%2CNVDA%2CJPM%2CBRK.B%2CTGT',
      ),
    )

    expect(invalid.status).toBe(400)
    expect(duplicate.status).toBe(400)
    expect(tooMany.status).toBe(400)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('returns 404 when a requested company is not in the SEC directory', async () => {
    vi.stubEnv('SEC_USER_AGENT', filingsTestUserAgent)
    const handler = await importHandler(secFilingsFetch())
    const response = await handler.fetch(
      new Request('http://localhost/api/sec/recent-filings?tickers=WMT%2CZZZZZZ'),
    )

    expect(response.status).toBe(404)
  })

  it('returns 405, 500, 429, and 502 with generic error responses', async () => {
    const userAgent = 'private recent filings user agent'
    vi.stubEnv('SEC_USER_AGENT', userAgent)
    const fetchImpl = secFilingsFetch()
    const handler = await importHandler(fetchImpl)
    const methodNotAllowed = await handler.fetch(
      new Request('http://localhost/api/sec/recent-filings', {
        method: 'POST',
      }),
    )
    expect(methodNotAllowed.status).toBe(405)
    expect(fetchImpl).not.toHaveBeenCalled()

    vi.stubEnv('SEC_USER_AGENT', '')
    const missingAgentHandler = await importHandler(fetchImpl)
    const missingAgent = await missingAgentHandler.fetch(
      new Request('http://localhost/api/sec/recent-filings'),
    )
    expect(missingAgent.status).toBe(500)
    expect(fetchImpl).not.toHaveBeenCalled()

    vi.stubEnv('SEC_USER_AGENT', userAgent)
    const rateLimitHandler = await importHandler(
      secFilingsFetch({
        submissionResponse: () =>
          new Response(null, {
            status: 429,
            headers: { 'Retry-After': '31' },
          }),
      }),
    )
    const rateLimited = await rateLimitHandler.fetch(
      new Request(
        'http://localhost/api/sec/recent-filings?tickers=WMT',
      ),
    )
    expect(rateLimited.status).toBe(429)
    expect(rateLimited.headers.get('Retry-After')).toBe('31')
    expect(await rateLimited.text()).not.toContain(userAgent)

    const failingHandler = await importHandler(
      secFilingsFetch({
        submissionResponse: () => {
          throw new Error(userAgent)
        },
      }),
    )
    const upstreamFailure = await failingHandler.fetch(
      new Request('http://localhost/api/sec/recent-filings?tickers=WMT'),
    )
    expect(upstreamFailure.status).toBe(502)
    expect(await upstreamFailure.text()).not.toContain(userAgent)
  })
})

import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  filingsTestUserAgent,
  secFilingsFetch,
} from './filings-fixtures'

const marketFilingUrl =
  'https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/aapl-10k.htm'
const marketAtomResponse = `<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <title>10-K - Apple Inc. (0000320193) (Filer)</title>
    <link rel="alternate" href="${marketFilingUrl}"/>
    <updated>2026-03-10T12:00:00-04:00</updated>
  </entry>
</feed>`

interface MarketFetchOptions {
  atom?: () => Response | Promise<Response>
}

function marketFilingsFetch(options: MarketFetchOptions = {}) {
  const calls: Array<{ url: string; init: RequestInit | undefined }> = []
  const fetchImpl = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input)
    calls.push({ url, init })
    if (url === 'https://www.sec.gov/files/company_tickers.json') {
      return Response.json({
        0: { cik_str: 320193, ticker: 'AAPL', title: 'Apple Inc.' },
      })
    }
    if (url.startsWith('https://www.sec.gov/cgi-bin/browse-edgar?')) {
      return options.atom ? options.atom() : new Response(marketAtomResponse)
    }
    throw new Error('Unexpected SEC request.')
  })
  return { fetchImpl, calls }
}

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

describe('GET /api/sec/recent-filings?scope=market', () => {
  it('returns the shared filings contract with market-feed cache headers', async () => {
    vi.stubEnv('SEC_USER_AGENT', filingsTestUserAgent)
    const { fetchImpl, calls } = marketFilingsFetch()
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(
      new Request(
        'http://localhost/api/sec/recent-filings?scope=market&form=10-K&limit=5',
      ),
    )
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=0')
    expect(response.headers.get('Vercel-CDN-Cache-Control')).toBe(
      'max-age=900, stale-while-revalidate=3600',
    )
    expect(body.filings).toHaveLength(1)
    expect(body.filings[0]).toMatchObject({
      ticker: 'AAPL',
      cik: '0000320193',
      companyName: 'Apple Inc.',
      form: '10-K',
      filingDate: '2026-03-10',
      reportDate: null,
      primaryDocument: 'aapl-10k.htm',
      primaryDocDescription: null,
      items: null,
      filingUrl: marketFilingUrl,
      isInsiderForm: false,
    })
    expect(calls).toHaveLength(2)
    expect(calls[1].url).toBe(
      'https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=10-K&owner=include&count=40&output=atom',
    )
    expect(calls[1].init?.headers).toMatchObject({
      'User-Agent': filingsTestUserAgent,
    })
  })

  it('rejects invalid scope, market filters, and tickers-scope filters', async () => {
    vi.stubEnv('SEC_USER_AGENT', filingsTestUserAgent)
    const { fetchImpl } = marketFilingsFetch()
    const handler = await importHandler(fetchImpl)
    const queries = [
      '?scope=invalid',
      '?scope=market&form=invalid',
      '?scope=market&limit=0',
      '?scope=market&limit=101',
      '?scope=market&form=4&form=8-K',
      '?scope=market&tickers=AAPL',
      '?scope=tickers&form=10-K',
    ]
    const responses = await Promise.all(
      queries.map((query) =>
        handler.fetch(
          new Request(`http://localhost/api/sec/recent-filings${query}`),
        ),
      ),
    )

    expect(responses.map((response) => response.status)).toEqual(
      queries.map(() => 400),
    )
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('returns 500 when SEC_USER_AGENT is missing', async () => {
    vi.stubEnv('SEC_USER_AGENT', ' ')
    const { fetchImpl } = marketFilingsFetch()
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(
      new Request('http://localhost/api/sec/recent-filings?scope=market'),
    )

    expect(response.status).toBe(500)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('returns 429 with Retry-After when the market Atom feed is rate-limited', async () => {
    vi.stubEnv('SEC_USER_AGENT', filingsTestUserAgent)
    const { fetchImpl } = marketFilingsFetch({
      atom: () =>
        new Response(null, {
          status: 429,
          headers: { 'Retry-After': '23' },
        }),
    })
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(
      new Request(
        'http://localhost/api/sec/recent-filings?scope=market&form=10-K',
      ),
    )

    expect(response.status).toBe(429)
    expect(response.headers.get('Retry-After')).toBe('23')
  })

  it('returns 502 for invalid market Atom XML', async () => {
    vi.stubEnv('SEC_USER_AGENT', filingsTestUserAgent)
    const { fetchImpl } = marketFilingsFetch({
      atom: () => new Response('<feed><entry>'),
    })
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(
      new Request(
        'http://localhost/api/sec/recent-filings?scope=market&form=10-K',
      ),
    )

    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({
      error: 'Unable to load SEC market filings.',
    })
  })
})

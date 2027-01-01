import { afterEach, describe, expect, it, vi } from 'vitest'

const userAgent = 'Equity Research test contact@example.com'
const filingsUrl =
  'https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/aapl-10k.htm'
const tickerDirectory = {
  0: { cik_str: 320193, ticker: 'AAPL', title: 'Apple Inc.' },
}
const atomResponse = `<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <title>10-K - Apple Inc. (0000320193) (Filer)</title>
    <link rel="alternate" href="${filingsUrl}"/>
    <updated>2026-03-10T12:00:00-04:00</updated>
  </entry>
</feed>`

interface FetchOptions {
  atom?: () => Response | Promise<Response>
}

function secFetch(options: FetchOptions = {}) {
  const calls: Array<{ url: string; init: RequestInit | undefined }> = []
  const fetchImpl = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input)
    calls.push({ url, init })
    if (url === 'https://www.sec.gov/files/company_tickers.json') {
      return Response.json(tickerDirectory)
    }
    if (url.startsWith('https://www.sec.gov/cgi-bin/browse-edgar?')) {
      return options.atom ? options.atom() : new Response(atomResponse)
    }
    throw new Error('Unexpected SEC request.')
  })
  return { fetchImpl, calls }
}

async function importHandler(fetchImpl: typeof fetch) {
  vi.resetModules()
  vi.stubGlobal('fetch', fetchImpl)
  return (await import('../../../api/sec/market-filings.js')).default
}

function getMarketFilings(query = ''): Request {
  return new Request(`http://localhost/api/sec/market-filings${query}`)
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('GET /api/sec/market-filings', () => {
  it('returns the shared filings contract newest-first with cache headers', async () => {
    vi.stubEnv('SEC_USER_AGENT', userAgent)
    const { fetchImpl, calls } = secFetch()
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(getMarketFilings('?form=10-K&limit=5'))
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
      filingUrl: filingsUrl,
      isInsiderForm: false,
    })
    expect(calls).toHaveLength(2)
    expect(calls[1].url).toBe(
      'https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=10-K&owner=include&count=40&output=atom',
    )
    expect(calls[1].init?.headers).toMatchObject({
      'User-Agent': userAgent,
    })
  })

  it('returns 400 for invalid or repeated form and limit parameters', async () => {
    vi.stubEnv('SEC_USER_AGENT', userAgent)
    const { fetchImpl } = secFetch()
    const handler = await importHandler(fetchImpl)
    const queries = [
      '?form=invalid',
      '?limit=0',
      '?limit=101',
      '?form=4&form=8-K',
      '?limit=1&limit=2',
      '?extra=true',
    ]
    const responses = await Promise.all(
      queries.map((query) => handler.fetch(getMarketFilings(query))),
    )

    expect(responses.map((response) => response.status)).toEqual(
      queries.map(() => 400),
    )
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('returns 405 with Allow: GET for other methods', async () => {
    const { fetchImpl } = secFetch()
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(
      new Request('http://localhost/api/sec/market-filings', {
        method: 'POST',
      }),
    )

    expect(response.status).toBe(405)
    expect(response.headers.get('Allow')).toBe('GET')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('returns 500 when SEC_USER_AGENT is missing', async () => {
    vi.stubEnv('SEC_USER_AGENT', ' ')
    const { fetchImpl } = secFetch()
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(getMarketFilings())

    expect(response.status).toBe(500)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('returns 429 with Retry-After when SEC rate-limits the Atom feed', async () => {
    vi.stubEnv('SEC_USER_AGENT', userAgent)
    const { fetchImpl } = secFetch({
      atom: () =>
        new Response(null, {
          status: 429,
          headers: { 'Retry-After': '23' },
        }),
    })
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(getMarketFilings('?form=10-K'))

    expect(response.status).toBe(429)
    expect(response.headers.get('Retry-After')).toBe('23')
  })

  it('returns 502 for invalid Atom XML', async () => {
    vi.stubEnv('SEC_USER_AGENT', userAgent)
    const { fetchImpl } = secFetch({
      atom: () => new Response('<feed><entry>'),
    })
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(getMarketFilings('?form=10-K'))

    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({
      error: 'Unable to load SEC market filings.',
    })
  })
})

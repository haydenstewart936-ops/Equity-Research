import { afterEach, describe, expect, it, vi } from 'vitest'

const geminiKey = 'test-secret-gemini-key'
const secUserAgent = 'Equity Research test contact@example.com'
const filingUrl =
  'https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/aapl-20260926.htm'
const geminiJson = {
  candidates: [
    {
      content: {
        parts: [
          {
            text: JSON.stringify({
              summary: 'Revenue was $12 billion.',
              keyPoints: ['Revenue: $12 billion.'],
            }),
          },
        ],
      },
    },
  ],
}

interface FetchCall {
  url: string
  init: RequestInit | undefined
}

interface FetchOptions {
  filingResponse?: () => Response | Promise<Response>
  geminiResponse?: () => Response | Promise<Response>
  rejectWith?: Error
}

function providerFetch(options: FetchOptions = {}): {
  fetchImpl: typeof fetch
  calls: FetchCall[]
} {
  const calls: FetchCall[] = []
  const fetchImpl = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input)
    calls.push({ url, init })
    if (options.rejectWith) throw options.rejectWith
    if (url === filingUrl) {
      return options.filingResponse
        ? options.filingResponse()
        : new Response('<html><p>Revenue was $12 billion.</p></html>')
    }
    return options.geminiResponse
      ? options.geminiResponse()
      : Response.json(geminiJson)
  })
  return { fetchImpl, calls }
}

async function importHandler(fetchImpl: typeof fetch) {
  vi.resetModules()
  vi.stubGlobal('fetch', fetchImpl)
  return (await import('../../../api/sec/summarize-filing.js')).default
}

function postSummary(
  body: unknown = { filingUrl },
): Request {
  return new Request('http://localhost/api/sec/summarize-filing', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('POST /api/sec/summarize-filing', () => {
  it('returns a valid summary and keeps credentials out of URLs and response data', async () => {
    vi.stubEnv('GEMINI_API_KEY', geminiKey)
    vi.stubEnv('SEC_USER_AGENT', secUserAgent)
    const { fetchImpl, calls } = providerFetch()
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(
      postSummary({
        filingUrl,
        form: '10-K',
        ticker: 'AAPL',
        companyName: 'Apple Inc.',
      }),
    )
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=0')
    expect(response.headers.get('Vercel-CDN-Cache-Control')).toBe(
      'max-age=3600, stale-while-revalidate=86400',
    )
    expect(body).toMatchObject({
      filingUrl,
      summary: 'Revenue was $12 billion.',
      keyPoints: ['Revenue: $12 billion.'],
      model: 'gemini-3.5-flash-lite',
      source: 'gemini',
      truncated: false,
    })
    expect(new Date(body.generatedAt).toISOString()).toBe(body.generatedAt)
    expect(calls.map((call) => call.url)).toEqual([
      filingUrl,
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
    ])
    expect(calls.map((call) => call.url).join(' ')).not.toContain(geminiKey)
    expect(calls[0].init?.headers).toMatchObject({
      'User-Agent': secUserAgent,
    })
    expect(calls[1].init?.headers).toMatchObject({
      'x-goog-api-key': geminiKey,
    })
    expect(JSON.stringify(body)).not.toContain(geminiKey)
  })

  it('returns 400 for malformed bodies and disallowed SEC filing URLs', async () => {
    vi.stubEnv('GEMINI_API_KEY', geminiKey)
    vi.stubEnv('SEC_USER_AGENT', secUserAgent)
    const { fetchImpl } = providerFetch()
    const handler = await importHandler(fetchImpl)
    const invalidUrlBodies = [
      { filingUrl: 'http://www.sec.gov/Archives/edgar/data/1/file.htm' },
      { filingUrl: 'https://example.com/Archives/edgar/data/1/file.htm' },
      { filingUrl: 'https://www.sec.gov/Archives/edgar/data/1/../file.htm' },
      { filingUrl: 'https://www.sec.gov/Archives/edgar/1/file.htm' },
      { filingUrl, extra: true },
    ]

    const malformed = await handler.fetch(
      new Request('http://localhost/api/sec/summarize-filing', {
        method: 'POST',
        body: '{invalid',
      }),
    )
    const invalidResponses = await Promise.all(
      invalidUrlBodies.map((body) => handler.fetch(postSummary(body))),
    )

    expect(malformed.status).toBe(400)
    expect(invalidResponses.map((response) => response.status)).toEqual(
      invalidUrlBodies.map(() => 400),
    )
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('returns 503 when GEMINI_API_KEY is missing or blank', async () => {
    vi.stubEnv('GEMINI_API_KEY', '  ')
    vi.stubEnv('SEC_USER_AGENT', secUserAgent)
    const { fetchImpl } = providerFetch()
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(postSummary())

    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({
      error: 'AI summaries are not configured on this server.',
    })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('returns 500 when SEC_USER_AGENT is missing', async () => {
    vi.stubEnv('GEMINI_API_KEY', geminiKey)
    vi.stubEnv('SEC_USER_AGENT', ' ')
    const { fetchImpl } = providerFetch()
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(postSummary())

    expect(response.status).toBe(500)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('returns 405 with Allow: POST for other methods', async () => {
    const { fetchImpl } = providerFetch()
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(
      new Request('http://localhost/api/sec/summarize-filing', {
        method: 'GET',
      }),
    )

    expect(response.status).toBe(405)
    expect(response.headers.get('Allow')).toBe('POST')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('returns 429 with Retry-After when a provider rate-limits the request', async () => {
    vi.stubEnv('GEMINI_API_KEY', geminiKey)
    vi.stubEnv('SEC_USER_AGENT', secUserAgent)
    const { fetchImpl } = providerFetch({
      geminiResponse: () =>
        new Response(null, {
          status: 429,
          headers: { 'Retry-After': '21' },
        }),
    })
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(postSummary())

    expect(response.status).toBe(429)
    expect(response.headers.get('Retry-After')).toBe('21')
    expect(await response.text()).not.toContain(geminiKey)
  })

  it.each([
    {
      stage: 'SEC',
      expectedMessage: 'SEC filing request failed (HTTP 403).',
      options: {
        filingResponse: () =>
          new Response('private upstream body', { status: 403 }),
      },
    },
    {
      stage: 'Gemini',
      expectedMessage: 'Gemini summary request failed (HTTP 404).',
      options: {
        geminiResponse: () =>
          new Response('private upstream body', { status: 404 }),
      },
    },
  ])('returns a safe $stage HTTP failure message', async ({
    expectedMessage,
    options,
  }) => {
    vi.stubEnv('GEMINI_API_KEY', geminiKey)
    vi.stubEnv('SEC_USER_AGENT', secUserAgent)
    const { fetchImpl } = providerFetch(options)
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(postSummary())
    const output = await response.text()

    expect(response.status).toBe(502)
    expect(JSON.parse(output)).toEqual({ error: expectedMessage })
    expect(output).not.toContain(geminiKey)
    expect(output).not.toContain(secUserAgent)
    expect(output).not.toContain('private upstream body')
  })

  it('sanitizes network failures without leaking credentials', async () => {
    vi.stubEnv('GEMINI_API_KEY', geminiKey)
    vi.stubEnv('SEC_USER_AGENT', secUserAgent)
    const { fetchImpl } = providerFetch({
      rejectWith: new Error(`${geminiKey} ${secUserAgent}`),
    })
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(postSummary())
    const output = await response.text()

    expect(response.status).toBe(502)
    expect(JSON.parse(output)).toEqual({
      error: 'SEC filing request failed.',
    })
    expect(output).not.toContain(geminiKey)
    expect(output).not.toContain(secUserAgent)
  })

  it('uses a valid GEMINI_MODEL override and rejects invalid overrides cleanly', async () => {
    vi.stubEnv('GEMINI_API_KEY', geminiKey)
    vi.stubEnv('SEC_USER_AGENT', secUserAgent)
    vi.stubEnv('GEMINI_MODEL', 'gemini-3.5-flash')
    const { fetchImpl, calls } = providerFetch()
    const handler = await importHandler(fetchImpl)
    const response = await handler.fetch(postSummary())
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.model).toBe('gemini-3.5-flash')
    expect(calls[1].url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent',
    )

    vi.stubEnv('GEMINI_MODEL', 'bad/model?key=x')
    const badFetch = providerFetch()
    const badHandler = await importHandler(badFetch.fetchImpl)
    const badResponse = await badHandler.fetch(postSummary())
    expect(badResponse.status).toBe(500)
    expect(await badResponse.json()).toEqual({
      error: 'Server configuration has an invalid GEMINI_MODEL.',
    })
    expect(badFetch.fetchImpl).not.toHaveBeenCalled()
  })
})

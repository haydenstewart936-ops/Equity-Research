import { describe, expect, it, vi } from 'vitest'
import {
  buildGeminiGenerateContentUrl,
  createCachedFilingSummaryClient,
  DEFAULT_FILING_SUMMARY_MODEL,
  extractFilingText,
  FilingSummaryUpstreamError,
  GEMINI_GENERATE_CONTENT_URL,
  isAllowedSecFilingUrl,
  resolveGeminiModel,
} from './filingSummary.js'

const filingUrl =
  'https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/aapl-20260926.htm'
const secHtml =
  '<html><head><style>.hidden{display:none}</style><script>secret()</script></head><body><p>Revenue&nbsp;was $12 billion.</p></body></html>'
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

describe('isAllowedSecFilingUrl', () => {
  it('accepts HTTPS SEC archive filing URLs', () => {
    expect(isAllowedSecFilingUrl(filingUrl)).toBe(true)
    expect(
      isAllowedSecFilingUrl(
        'https://sec.gov/Archives/edgar/data/320193/document.htm',
      ),
    ).toBe(true)
  })

  it.each([
    ['non-SEC host', 'https://example.com/Archives/edgar/data/1/file.htm'],
    ['HTTP', 'http://www.sec.gov/Archives/edgar/data/1/file.htm'],
    ['raw traversal', 'https://www.sec.gov/Archives/edgar/data/1/../file.htm'],
    [
      'encoded traversal',
      'https://www.sec.gov/Archives/edgar/data/1/%2e%2e/file.htm',
    ],
    ['bad path', 'https://www.sec.gov/Archives/edgar/1/file.htm'],
    [
      'credentials',
      'https://user:password@www.sec.gov/Archives/edgar/data/1/file.htm',
    ],
    ['explicit port', 'https://www.sec.gov:443/Archives/edgar/data/1/file.htm'],
  ])('rejects %s', (_reason, url) => {
    expect(isAllowedSecFilingUrl(url)).toBe(false)
  })
})

describe('extractFilingText', () => {
  it('strips scripts, styles, and HTML tags and collapses whitespace', () => {
    const extracted = extractFilingText(secHtml)

    expect(extracted.text).toBe('Revenue was $12 billion.')
    expect(extracted.text).not.toContain('secret()')
    expect(extracted.truncated).toBe(false)
  })

  it('caps extracted text and reports truncation', () => {
    expect(extractFilingText('<p>abcdefghijk</p>', 6)).toEqual({
      text: 'abcdef',
      truncated: true,
    })
    expect(extractFilingText('<p>short</p>', 20, true).truncated).toBe(true)
  })
})

describe('resolveGeminiModel and buildGeminiGenerateContentUrl', () => {
  it('defaults to gemini-3.5-flash-lite when unset or blank', () => {
    expect(resolveGeminiModel()).toBe('gemini-3.5-flash-lite')
    expect(resolveGeminiModel('   ')).toBe('gemini-3.5-flash-lite')
    expect(GEMINI_GENERATE_CONTENT_URL).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
    )
  })

  it('accepts valid override model IDs and rejects invalid characters', () => {
    expect(resolveGeminiModel('  gemini-3.5-pro_exp.1  ')).toBe(
      'gemini-3.5-pro_exp.1',
    )
    expect(buildGeminiGenerateContentUrl('gemini-3.5-flash')).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent',
    )
    expect(() => resolveGeminiModel('gemini/../../bad')).toThrow(
      'Invalid GEMINI_MODEL configuration.',
    )
    expect(() => resolveGeminiModel('gemini model?x=1')).toThrow(
      'Invalid GEMINI_MODEL configuration.',
    )
  })
})

describe('createCachedFilingSummaryClient', () => {
  it('fetches SEC text and Gemini JSON with private credentials, then caches and coalesces', async () => {
    let now = 1_767_225_600_000
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      if (String(input) === filingUrl) return new Response(secHtml)
      return Response.json(geminiJson)
    })
    const load = createCachedFilingSummaryClient({
      fetchImpl,
      now: () => now,
    })
    const request = { filingUrl, ticker: 'AAPL', form: '10-K' }
    const [first, concurrent] = await Promise.all([
      load('Research contact@example.com', 'private-gemini-key', request),
      load('Research contact@example.com', 'private-gemini-key', request),
    ])

    expect(first).toEqual(concurrent)
    expect(first).toMatchObject({
      filingUrl,
      summary: 'Revenue was $12 billion.',
      keyPoints: ['Revenue: $12 billion.'],
      model: DEFAULT_FILING_SUMMARY_MODEL,
      source: 'gemini',
      truncated: false,
      generatedAt: '2026-01-01T00:00:00.000Z',
    })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(fetchImpl).toHaveBeenNthCalledWith(
      1,
      filingUrl,
      expect.objectContaining({
        headers: {
          Accept: 'text/html,application/xhtml+xml,text/plain',
          'User-Agent': 'Research contact@example.com',
        },
        redirect: 'error',
        signal: expect.any(AbortSignal),
      }),
    )
    expect(fetchImpl).toHaveBeenNthCalledWith(
      2,
      GEMINI_GENERATE_CONTENT_URL,
      expect.objectContaining({
        headers: expect.objectContaining({
          'x-goog-api-key': 'private-gemini-key',
        }),
        signal: expect.any(AbortSignal),
      }),
    )
    expect(fetchImpl.mock.calls.map(([url]) => String(url))).not.toContain(
      'private-gemini-key',
    )

    await load('Research contact@example.com', 'private-gemini-key', request)
    expect(fetchImpl).toHaveBeenCalledTimes(2)

    now += 6 * 60 * 60 * 1000
    await load('Research contact@example.com', 'private-gemini-key', request)
    expect(fetchImpl).toHaveBeenCalledTimes(4)
  })

  it('sets truncated when downloaded or extracted filing text is capped', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      if (String(input) === filingUrl) {
        return new Response('<p>0123456789abcdefghij</p>')
      }
      return Response.json(geminiJson)
    })
    const load = createCachedFilingSummaryClient({
      fetchImpl,
      maxTextChars: 10,
    })

    const result = await load('contact@example.com', 'private-key', {
      filingUrl,
    })

    expect(result.truncated).toBe(true)
    const geminiRequest = fetchImpl.mock.calls[1][1]
    expect(String(geminiRequest?.body)).toContain('0123456789')
    expect(String(geminiRequest?.body)).not.toContain('abcdefghij')

    const downloadCappedFetch = vi.fn<typeof fetch>(async (input) => {
      if (String(input) === filingUrl) {
        return new Response('0123456789abcdefghij')
      }
      return Response.json(geminiJson)
    })
    const downloadCappedLoad = createCachedFilingSummaryClient({
      fetchImpl: downloadCappedFetch,
      maxDownloadBytes: 10,
    })
    const downloadCappedResult = await downloadCappedLoad(
      'contact@example.com',
      'private-key',
      { filingUrl },
    )

    expect(downloadCappedResult.truncated).toBe(true)
    expect(String(downloadCappedFetch.mock.calls[1][1]?.body)).toContain(
      '0123456789',
    )
    expect(String(downloadCappedFetch.mock.calls[1][1]?.body)).not.toContain(
      'abcdefghij',
    )
  })

  it.each(['json', ''])(
    'parses Gemini JSON wrapped in a %s markdown fence',
    async (language) => {
      const fencedJson = `\`\`\`${language}\n${JSON.stringify({
        summary: 'Revenue was $12 billion.',
        keyPoints: ['Revenue: $12 billion.'],
      })}\n\`\`\``
      const fetchImpl = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(new Response(secHtml))
        .mockResolvedValueOnce(
          Response.json({
            candidates: [{ content: { parts: [{ text: fencedJson }] } }],
          }),
        )
      const load = createCachedFilingSummaryClient({ fetchImpl })

      await expect(
        load('contact@example.com', 'private-key', { filingUrl }),
      ).resolves.toMatchObject({
        summary: 'Revenue was $12 billion.',
        keyPoints: ['Revenue: $12 billion.'],
      })
    },
  )

  it('reports safe SEC and Gemini stages with upstream HTTP status codes', async () => {
    const secFailure = createCachedFilingSummaryClient({
      fetchImpl: vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          new Response('private upstream body', { status: 403 }),
        ),
    })
    const geminiFailure = createCachedFilingSummaryClient({
      fetchImpl: vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(new Response(secHtml))
        .mockResolvedValueOnce(
          new Response('private upstream body', { status: 404 }),
        ),
    })

    await expect(
      secFailure('private SEC contact', 'private-gemini-key', { filingUrl }),
    ).rejects.toMatchObject({
      name: 'FilingSummaryUpstreamError',
      stage: 'sec',
      message: 'SEC filing request failed (HTTP 403).',
    } satisfies Partial<FilingSummaryUpstreamError>)
    await expect(
      geminiFailure('private SEC contact', 'private-gemini-key', {
        filingUrl,
      }),
    ).rejects.toMatchObject({
      name: 'FilingSummaryUpstreamError',
      stage: 'gemini',
      message: 'Gemini summary request failed (HTTP 404).',
    } satisfies Partial<FilingSummaryUpstreamError>)
  })

  it('reports invalid Gemini summary JSON as a typed Gemini error', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(secHtml))
      .mockResolvedValueOnce(
        Response.json({
          candidates: [{ content: { parts: [{ text: 'not JSON' }] } }],
        }),
      )
    const load = createCachedFilingSummaryClient({ fetchImpl })

    await expect(
      load('contact@example.com', 'private-key', { filingUrl }),
    ).rejects.toMatchObject({
      name: 'FilingSummaryUpstreamError',
      stage: 'gemini',
      message: 'Gemini returned invalid summary JSON.',
    } satisfies Partial<FilingSummaryUpstreamError>)
  })

  it('reports provider rate limits with Retry-After', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(null, {
        status: 429,
        headers: { 'Retry-After': '13' },
      }),
    )
    const load = createCachedFilingSummaryClient({ fetchImpl })

    await expect(
      load('contact@example.com', 'private-key', { filingUrl }),
    ).rejects.toMatchObject({
      name: 'FilingSummaryRateLimitError',
      retryAfterSeconds: 13,
    })
    expect(fetchImpl).toHaveBeenCalledOnce()
  })

  it('sanitizes network failures and malformed Gemini JSON', async () => {
    const secret = 'never-echo-this-key'
    const networkFailure = createCachedFilingSummaryClient({
      fetchImpl: vi.fn<typeof fetch>().mockRejectedValue(new Error(secret)),
    })
    const malformedGemini = createCachedFilingSummaryClient({
      fetchImpl: vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(new Response(secHtml))
        .mockResolvedValueOnce(new Response('{bad json')),
    })

    await expect(
      networkFailure('contact@example.com', secret, { filingUrl }),
    ).rejects.toThrow('SEC filing request failed.')
    await expect(
      malformedGemini('contact@example.com', secret, { filingUrl }),
    ).rejects.toThrow('Gemini returned invalid response JSON.')
  })

  it('uses an overridden model ID in the endpoint URL, response, and cache key', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      if (String(input) === filingUrl) return new Response(secHtml)
      return Response.json(geminiJson)
    })
    const load = createCachedFilingSummaryClient({ fetchImpl })

    const custom = await load(
      'contact@example.com',
      'private-key',
      { filingUrl },
      'gemini-3.5-flash',
    )
    expect(custom.model).toBe('gemini-3.5-flash')
    expect(fetchImpl).toHaveBeenNthCalledWith(
      2,
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent',
      expect.any(Object),
    )

    const defaultRes = await load('contact@example.com', 'private-key', {
      filingUrl,
    })
    expect(defaultRes.model).toBe('gemini-3.5-flash-lite')
    expect(fetchImpl).toHaveBeenCalledTimes(4)
  })
})

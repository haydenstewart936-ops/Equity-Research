import { afterEach, describe, expect, it, vi } from 'vitest'

async function importHandler(fetchImpl: typeof fetch) {
  vi.resetModules()
  vi.stubGlobal('fetch', fetchImpl)
  return (await import('../../../api/aapl/income-statement')).default
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('GET /api/aapl/income-statement', () => {
  it('returns 500 when SEC_USER_AGENT is missing', async () => {
    vi.stubEnv('SEC_USER_AGENT', '')
    const handler = await importHandler(vi.fn<typeof fetch>())

    const response = await handler.fetch(
      new Request('http://localhost/api/aapl/income-statement'),
    )

    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({
      error: 'Server configuration is missing SEC_USER_AGENT.',
    })
  })

  it('returns 405 and Allow: GET for non-GET requests', async () => {
    vi.stubEnv('SEC_USER_AGENT', 'Equity Research test test@example.com')
    const handler = await importHandler(vi.fn<typeof fetch>())

    const response = await handler.fetch(
      new Request('http://localhost/api/aapl/income-statement', {
        method: 'POST',
      }),
    )

    expect(response.status).toBe(405)
    expect(response.headers.get('Allow')).toBe('GET')
  })

  it('returns 429 with Retry-After when the SEC rate limits the request', async () => {
    vi.stubEnv('SEC_USER_AGENT', 'Equity Research test test@example.com')
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(null, {
        status: 429,
        headers: { 'Retry-After': '42' },
      }),
    )
    const handler = await importHandler(fetchImpl)

    const response = await handler.fetch(
      new Request('http://localhost/api/aapl/income-statement'),
    )

    expect(response.status).toBe(429)
    expect(response.headers.get('Retry-After')).toBe('42')
    expect(await response.json()).toEqual({
      error: 'SEC rate limit reached. Try again later.',
    })
  })

  it('returns 502 when the SEC request fails for another reason', async () => {
    vi.stubEnv('SEC_USER_AGENT', 'Equity Research test test@example.com')
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error('SEC is unavailable.'))
    const handler = await importHandler(fetchImpl)

    const response = await handler.fetch(
      new Request('http://localhost/api/aapl/income-statement'),
    )

    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({
      error: 'Unable to load Apple SEC income statement data.',
    })
  })
})

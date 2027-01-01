import { afterEach, describe, expect, it, vi } from 'vitest'
import savedAaplCompanyFacts from '../../../src/lib/fixtures/aapl-statements-companyfacts.json'
import type { SecCompanyFactsSnapshot } from '../../../src/lib/secCompanyFacts'

const snapshot = savedAaplCompanyFacts as unknown as SecCompanyFactsSnapshot

type StatementKind = 'balance-sheet' | 'cash-flow'

async function importHandler(kind: StatementKind, fetchImpl: typeof fetch) {
  vi.resetModules()
  vi.stubGlobal('fetch', fetchImpl)

  if (kind === 'balance-sheet') {
    return (await import('../../../api/aapl/balance-sheet')).default
  }

  return (await import('../../../api/aapl/cash-flow')).default
}

function responseFor(fetchImpl: ReturnType<typeof vi.fn<typeof fetch>>) {
  fetchImpl.mockResolvedValue(
    new Response(JSON.stringify(snapshot), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  )
  return fetchImpl
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
})

for (const kind of ['balance-sheet', 'cash-flow'] as const) {
  describe(`GET /api/aapl/${kind}`, () => {
    it('returns the matching five-year statement as JSON', async () => {
      vi.stubEnv('SEC_USER_AGENT', 'Equity Research test test@example.com')
      const fetchImpl = responseFor(vi.fn<typeof fetch>())
      const handler = await importHandler(kind, fetchImpl)

      const response = await handler.fetch(
        new Request(`http://localhost/api/aapl/${kind}`),
      )
      const body = await response.json()

      expect(response.status).toBe(200)
      expect(response.headers.get('Vercel-CDN-Cache-Control')).toContain(
        'max-age=86400',
      )
      expect(body.ticker).toBe('AAPL')
      expect(body.years).toHaveLength(5)
      if (kind === 'balance-sheet') {
        expect(body.years.at(-1).totalAssets.value).toBe(404_548_000_000)
      } else {
        expect(body.years.at(-1).netCashFromOperatingActivities.value).toBe(
          145_097_000_000,
        )
      }
    })

    it('returns 405 and Allow: GET for non-GET requests', async () => {
      vi.stubEnv('SEC_USER_AGENT', 'Equity Research test test@example.com')
      const fetchImpl = vi.fn<typeof fetch>()
      const handler = await importHandler(kind, fetchImpl)

      const response = await handler.fetch(
        new Request(`http://localhost/api/aapl/${kind}`, { method: 'POST' }),
      )

      expect(response.status).toBe(405)
      expect(response.headers.get('Allow')).toBe('GET')
      expect(fetchImpl).not.toHaveBeenCalled()
    })

    it('returns 500 when SEC_USER_AGENT is missing', async () => {
      vi.stubEnv('SEC_USER_AGENT', '')
      const handler = await importHandler(kind, vi.fn<typeof fetch>())

      const response = await handler.fetch(
        new Request(`http://localhost/api/aapl/${kind}`),
      )

      expect(response.status).toBe(500)
      expect(await response.json()).toEqual({
        error: 'Server configuration is missing SEC_USER_AGENT.',
      })
    })

    it('returns 429 with Retry-After when the SEC rate limits the request', async () => {
      vi.stubEnv('SEC_USER_AGENT', 'Equity Research test test@example.com')
      const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
        new Response(null, {
          status: 429,
          headers: { 'Retry-After': '42' },
        }),
      )
      const handler = await importHandler(kind, fetchImpl)

      const response = await handler.fetch(
        new Request(`http://localhost/api/aapl/${kind}`),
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
      const handler = await importHandler(kind, fetchImpl)

      const response = await handler.fetch(
        new Request(`http://localhost/api/aapl/${kind}`),
      )

      expect(response.status).toBe(502)
      expect(await response.json()).toEqual({
        error:
          kind === 'balance-sheet'
            ? 'Unable to load Apple SEC balance sheet data.'
            : 'Unable to load Apple SEC cash flow statement data.',
      })
    })
  })
}

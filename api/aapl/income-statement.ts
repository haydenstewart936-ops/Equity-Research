import {
  createCachedAaplIncomeStatementLoader,
  SecRateLimitError,
} from '../../src/lib/secCompanyFacts.js'

const loadAaplIncomeStatement = createCachedAaplIncomeStatementLoader()

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'GET') {
      return Response.json(
        { error: 'This endpoint only supports GET requests.' },
        { status: 405, headers: { Allow: 'GET', 'Cache-Control': 'no-store' } },
      )
    }

    const userAgent = process.env.SEC_USER_AGENT?.trim()
    if (!userAgent) {
      return Response.json(
        { error: 'Server configuration is missing SEC_USER_AGENT.' },
        { status: 500, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    try {
      const data = await loadAaplIncomeStatement(userAgent)
      return Response.json(data, {
        headers: {
          'Cache-Control': 'public, max-age=0',
          'Vercel-CDN-Cache-Control':
            'max-age=86400, stale-while-revalidate=604800, stale-if-error=604800',
        },
      })
    } catch (error) {
      if (error instanceof SecRateLimitError) {
        return Response.json(
          { error: 'SEC rate limit reached. Try again later.' },
          {
            status: 429,
            headers: {
              'Retry-After': String(error.retryAfterSeconds),
              'Cache-Control': 'no-store',
            },
          },
        )
      }

      return Response.json(
        { error: 'Unable to load Apple SEC income statement data.' },
        { status: 502, headers: { 'Cache-Control': 'no-store' } },
      )
    }
  },
}

import {
  loadSecCompanyTickerDirectory,
  searchSecCompanies,
  SecMultiCompanyRateLimitError,
} from '../../src/lib/secMultiCompany.js'

const SUCCESS_HEADERS = {
  'Cache-Control': 'public, max-age=0',
  'Vercel-CDN-Cache-Control':
    'max-age=86400, stale-while-revalidate=604800, stale-if-error=604800',
}

function badQuery(query: string | null): boolean {
  if (query === null) return true
  const trimmed = query.trim()
  const hasControlCharacters = [...trimmed].some((character) => {
    const code = character.charCodeAt(0)
    return code < 0x20 || code === 0x7f
  })
  return (
    trimmed.length === 0 ||
    trimmed.length > 100 ||
    hasControlCharacters
  )
}

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'GET') {
      return Response.json(
        { error: 'This endpoint only supports GET requests.' },
        { status: 405, headers: { Allow: 'GET', 'Cache-Control': 'no-store' } },
      )
    }

    const query = new URL(request.url).searchParams.get('q')
    if (badQuery(query)) {
      return Response.json(
        { error: 'Provide a non-empty search query of at most 100 characters.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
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
      const directory = await loadSecCompanyTickerDirectory(userAgent)
      return Response.json(searchSecCompanies(directory, query as string), {
        headers: SUCCESS_HEADERS,
      })
    } catch (error) {
      if (error instanceof SecMultiCompanyRateLimitError) {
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
        { error: 'Unable to search SEC companies.' },
        { status: 502, headers: { 'Cache-Control': 'no-store' } },
      )
    }
  },
}

import { normalizeTicker } from '../../../src/lib/secTickerLookup.js'
import {
  industryFromSecCompanySubmissions,
  loadSecCompanyFacts,
  loadSecCompanySubmissions,
  loadSecCompanyTickerDirectory,
  SecMultiCompanyRateLimitError,
} from '../../../src/lib/secMultiCompany.js'
import { parseSecMultiCompanyValuationInputs } from '../../../src/lib/secMultiCompanyStatements.js'

const SUCCESS_HEADERS = {
  'Cache-Control': 'public, max-age=0',
  'Vercel-CDN-Cache-Control':
    'max-age=86400, stale-while-revalidate=604800, stale-if-error=604800',
}

function tickerFromPath(pathname: string): string | null {
  const segments = pathname.split('/')
  if (
    segments.length !== 5 ||
    segments[1] !== 'api' ||
    segments[2] !== 'sec' ||
    segments[4] !== 'valuation-inputs' ||
    !segments[3]
  ) {
    return null
  }

  try {
    return decodeURIComponent(segments[3])
  } catch {
    return null
  }
}

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'GET') {
      return Response.json(
        { error: 'This endpoint only supports GET requests.' },
        { status: 405, headers: { Allow: 'GET', 'Cache-Control': 'no-store' } },
      )
    }

    const ticker = normalizeTicker(
      tickerFromPath(new URL(request.url).pathname),
    )
    if (!ticker) {
      return Response.json(
        { error: 'Invalid ticker.' },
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
      const company = directory.lookup(ticker)
      if (!company) {
        return Response.json(
          { error: 'Ticker was not found in the SEC company directory.' },
          { status: 404, headers: { 'Cache-Control': 'no-store' } },
        )
      }

      const [facts, submissions] = await Promise.all([
        loadSecCompanyFacts(userAgent, company.cik),
        loadSecCompanySubmissions(userAgent, company.cik),
      ])
      const valuationInputs = parseSecMultiCompanyValuationInputs(
        facts,
        ticker,
        company.cik,
      )
      return Response.json(
        {
          ...valuationInputs,
          industry: industryFromSecCompanySubmissions(submissions),
        },
        { headers: SUCCESS_HEADERS },
      )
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
        { error: 'Unable to load SEC valuation inputs.' },
        { status: 502, headers: { 'Cache-Control': 'no-store' } },
      )
    }
  },
}

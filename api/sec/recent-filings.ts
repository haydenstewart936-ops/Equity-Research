import { normalizeTicker } from '../../src/lib/secTickerLookup.js'
import {
  DEFAULT_RECENT_FILINGS_TICKERS,
  loadSecFilingsSubmissions,
  MAX_RECENT_FILINGS_RESULTS,
  parseSecSubmissionsFilings,
  SecFilingsFeedRateLimitError,
} from '../../src/lib/secFilingsFeed.js'
import {
  loadSecCompanyTickerDirectory,
  SecMultiCompanyRateLimitError,
} from '../../src/lib/secMultiCompany.js'
import type {
  SecFilingsCompany,
} from '../../src/lib/secFilingsFeed.js'
import type { SecFilingsFeedResponse } from '../../src/types/secFilings.js'

const SUCCESS_HEADERS = {
  'Cache-Control': 'public, max-age=0',
  'Vercel-CDN-Cache-Control':
    'max-age=1800, stale-while-revalidate=86400',
}

function tickersFromQuery(url: URL): string[] | null {
  for (const key of url.searchParams.keys()) {
    if (key !== 'tickers') return null
  }

  const values = url.searchParams.getAll('tickers')
  if (values.length > 1) return null
  const rawTickers =
    values.length === 0
      ? [...DEFAULT_RECENT_FILINGS_TICKERS]
      : values[0].split(',').map((ticker) => ticker.trim())
  if (
    rawTickers.length === 0 ||
    rawTickers.length > 6 ||
    rawTickers.some((ticker) => ticker.length === 0)
  ) {
    return null
  }

  const normalized: string[] = []
  for (const rawTicker of rawTickers) {
    const ticker = normalizeTicker(rawTicker)
    if (!ticker) return null
    normalized.push(ticker)
  }
  return new Set(normalized).size === normalized.length ? normalized : null
}

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'GET') {
      return Response.json(
        { error: 'This endpoint only supports GET requests.' },
        { status: 405, headers: { Allow: 'GET', 'Cache-Control': 'no-store' } },
      )
    }

    const url = new URL(request.url)
    const tickers = tickersFromQuery(url)
    if (!tickers) {
      return Response.json(
        {
          error:
            'Provide one to six valid, comma-separated ticker symbols.',
        },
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
      const companies: SecFilingsCompany[] = []
      const seenCiks = new Set<string>()
      for (const ticker of tickers) {
        const company = directory.lookup(ticker)
        if (!company) {
          return Response.json(
            { error: 'Ticker was not found in the SEC company directory.' },
            { status: 404, headers: { 'Cache-Control': 'no-store' } },
          )
        }
        if (seenCiks.has(company.cik)) continue
        seenCiks.add(company.cik)
        companies.push({
          ticker,
          cik: company.cik,
          companyName: company.title,
        })
      }

      const companyFilings = await Promise.all(
        companies.map(async (company) => {
          const submissions = await loadSecFilingsSubmissions(
            userAgent,
            company.cik,
          )
          return parseSecSubmissionsFilings(submissions, company)
        }),
      )
      const filings = companyFilings
        .flat()
        .sort(
          (left, right) =>
            right.filingDate.localeCompare(left.filingDate) ||
            right.filingUrl.localeCompare(left.filingUrl),
        )
        .slice(0, MAX_RECENT_FILINGS_RESULTS)
      const body: SecFilingsFeedResponse = { filings }
      return Response.json(body, { headers: SUCCESS_HEADERS })
    } catch (error) {
      if (
        error instanceof SecFilingsFeedRateLimitError ||
        error instanceof SecMultiCompanyRateLimitError
      ) {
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
        { error: 'Unable to load SEC recent filings.' },
        { status: 502, headers: { 'Cache-Control': 'no-store' } },
      )
    }
  },
}

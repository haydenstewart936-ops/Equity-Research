import { normalizeTicker } from '../../../src/lib/secTickerLookup.js'
import {
  filterSecFilings,
  isSecResearchFilingForm,
  loadSecFilingsSubmissions,
  parseSecSubmissionsFilings,
  SecFilingsFeedRateLimitError,
  DEFAULT_TICKER_FILINGS_LIMIT,
  MAX_TICKER_FILINGS_LIMIT,
  type SecResearchFilingForm,
} from '../../../src/lib/secFilingsFeed.js'
import {
  loadSecCompanyTickerDirectory,
  SecMultiCompanyRateLimitError,
} from '../../../src/lib/secMultiCompany.js'
import type { SecFilingsFeedResponse } from '../../../src/types/secFilings.js'

const SUCCESS_HEADERS = {
  'Cache-Control': 'public, max-age=0',
  'Vercel-CDN-Cache-Control':
    'max-age=1800, stale-while-revalidate=86400',
}

function tickerFromPath(pathname: string): string | null {
  const segments = pathname.split('/')
  if (
    segments.length !== 5 ||
    segments[1] !== 'api' ||
    segments[2] !== 'sec' ||
    segments[4] !== 'filings' ||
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

function queryOptions(url: URL):
  | { valid: false }
  | { valid: true; form?: SecResearchFilingForm; limit: number } {
  for (const key of url.searchParams.keys()) {
    if (key !== 'ticker' && key !== 'form' && key !== 'limit') {
      return { valid: false }
    }
  }

  const formValues = url.searchParams.getAll('form')
  const limitValues = url.searchParams.getAll('limit')
  if (formValues.length > 1 || limitValues.length > 1) {
    return { valid: false }
  }

  const formValue = formValues[0]
  if (formValue !== undefined && !isSecResearchFilingForm(formValue)) {
    return { valid: false }
  }

  const rawLimit = limitValues[0]
  let limit = DEFAULT_TICKER_FILINGS_LIMIT
  if (rawLimit !== undefined) {
    if (!/^[1-9]\d*$/.test(rawLimit)) return { valid: false }
    limit = Number(rawLimit)
    if (!Number.isSafeInteger(limit) || limit > MAX_TICKER_FILINGS_LIMIT) {
      return { valid: false }
    }
  }

  return {
    valid: true,
    ...(formValue === undefined ? {} : { form: formValue }),
    limit,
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

    const url = new URL(request.url)
    const ticker = normalizeTicker(tickerFromPath(url.pathname))
    if (!ticker) {
      return Response.json(
        { error: 'Invalid ticker.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const options = queryOptions(url)
    if (!options.valid) {
      return Response.json(
        { error: 'Invalid form or limit query parameter.' },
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

      const submissions = await loadSecFilingsSubmissions(
        userAgent,
        company.cik,
      )
      const filings = filterSecFilings(
        parseSecSubmissionsFilings(submissions, {
          ticker,
          cik: company.cik,
          companyName: company.title,
        }),
        { form: options.form, limit: options.limit },
      )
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
        { error: 'Unable to load SEC filings.' },
        { status: 502, headers: { 'Cache-Control': 'no-store' } },
      )
    }
  },
}

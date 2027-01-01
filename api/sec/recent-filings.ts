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
import {
  loadSecMarketFilings,
  SEC_MARKET_FILING_FORMS,
  SecMarketFilingsRateLimitError,
  type SecMarketFilingForm,
} from '../../src/lib/secMarketFilings.js'
import type {
  SecFilingsCompany,
} from '../../src/lib/secFilingsFeed.js'
import type { SecFilingsFeedResponse } from '../../src/types/secFilings.js'

const TICKER_SUCCESS_HEADERS = {
  'Cache-Control': 'public, max-age=0',
  'Vercel-CDN-Cache-Control':
    'max-age=1800, stale-while-revalidate=86400',
}

const MARKET_SUCCESS_HEADERS = {
  'Cache-Control': 'public, max-age=0',
  'Vercel-CDN-Cache-Control':
    'max-age=900, stale-while-revalidate=3600',
}

type RecentFilingsScope = 'tickers' | 'market'

function isMarketFilingForm(value: string): value is SecMarketFilingForm {
  return SEC_MARKET_FILING_FORMS.some((form) => form === value)
}

function scopeFromQuery(url: URL): RecentFilingsScope | null {
  const values = url.searchParams.getAll('scope')
  if (values.length > 1) return null
  const scope = values[0] ?? 'tickers'
  return scope === 'tickers' || scope === 'market' ? scope : null
}

function tickersFromQuery(url: URL): string[] | null {
  for (const key of url.searchParams.keys()) {
    if (key !== 'scope' && key !== 'tickers') return null
  }

  const scopeValues = url.searchParams.getAll('scope')
  if (scopeValues.length > 1 || (scopeValues[0] && scopeValues[0] !== 'tickers')) {
    return null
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

function marketOptionsFromQuery(
  url: URL,
):
  | { form?: SecMarketFilingForm; limit: number }
  | null {
  for (const key of url.searchParams.keys()) {
    if (key !== 'scope' && key !== 'form' && key !== 'limit') return null
  }

  const scopeValues = url.searchParams.getAll('scope')
  const formValues = url.searchParams.getAll('form')
  const limitValues = url.searchParams.getAll('limit')
  if (
    scopeValues.length !== 1 ||
    scopeValues[0] !== 'market' ||
    formValues.length > 1 ||
    limitValues.length > 1
  ) {
    return null
  }

  const form = formValues[0]
  if (form !== undefined && !isMarketFilingForm(form)) {
    return null
  }

  const rawLimit = limitValues[0]
  let limit = 40
  if (rawLimit !== undefined) {
    if (!/^[1-9]\d*$/.test(rawLimit)) return null
    limit = Number(rawLimit)
    if (!Number.isSafeInteger(limit) || limit > 100) return null
  }

  return {
    ...(form === undefined ? {} : { form }),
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
    const scope = scopeFromQuery(url)
    if (!scope) {
      return Response.json(
        { error: 'Invalid scope query parameter.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const tickers = scope === 'tickers' ? tickersFromQuery(url) : null
    const marketOptions =
      scope === 'market' ? marketOptionsFromQuery(url) : null
    if (scope === 'tickers' && !tickers) {
      return Response.json(
        {
          error:
            'Provide one to six valid, comma-separated ticker symbols.',
        },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      )
    }
    if (scope === 'market' && !marketOptions) {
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
      if (scope === 'market' && marketOptions) {
        const marketFilings = await loadSecMarketFilings(
          userAgent,
          marketOptions.form ? { form: marketOptions.form } : undefined,
        )
        const body: SecFilingsFeedResponse = {
          filings: marketFilings
            .filter(
              (filing) =>
                !marketOptions.form || filing.form === marketOptions.form,
            )
            .slice(0, marketOptions.limit),
        }
        return Response.json(body, { headers: MARKET_SUCCESS_HEADERS })
      }

      if (!tickers) {
        return Response.json(
          {
            error:
              'Provide one to six valid, comma-separated ticker symbols.',
          },
          { status: 400, headers: { 'Cache-Control': 'no-store' } },
        )
      }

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
      return Response.json(body, { headers: TICKER_SUCCESS_HEADERS })
    } catch (error) {
      if (
        error instanceof SecFilingsFeedRateLimitError ||
        error instanceof SecMarketFilingsRateLimitError ||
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
        {
          error:
            scope === 'market'
              ? 'Unable to load SEC market filings.'
              : 'Unable to load SEC recent filings.',
        },
        { status: 502, headers: { 'Cache-Control': 'no-store' } },
      )
    }
  },
}

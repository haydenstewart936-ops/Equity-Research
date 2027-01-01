import {
  loadMarketQuote,
  MarketQuoteRateLimitError,
} from '../../src/lib/marketQuote.js'
import { normalizeTicker } from '../../src/lib/secTickerLookup.js'

const SUCCESS_HEADERS = {
  'Cache-Control': 'public, max-age=0',
  'Vercel-CDN-Cache-Control':
    'max-age=60, stale-while-revalidate=300',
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
    const tickerValues = url.searchParams.getAll('ticker')
    const ticker =
      tickerValues.length === 1 ? normalizeTicker(tickerValues[0]) : null
    if (!ticker) {
      return Response.json(
        { error: 'A valid ticker query parameter is required.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const apiKey = process.env.FINNHUB_API_KEY?.trim()
    if (!apiKey) {
      return Response.json(
        { error: 'Market quotes are not configured on this server.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    try {
      const quote = await loadMarketQuote(apiKey, ticker)
      if (!quote) {
        return Response.json(
          { error: 'Market quote was not found.' },
          { status: 404, headers: { 'Cache-Control': 'no-store' } },
        )
      }

      return Response.json(quote, { headers: SUCCESS_HEADERS })
    } catch (error) {
      if (error instanceof MarketQuoteRateLimitError) {
        return Response.json(
          { error: 'Market quote provider rate limit reached.' },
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
        { error: 'Unable to load market quote.' },
        { status: 502, headers: { 'Cache-Control': 'no-store' } },
      )
    }
  },
}

import {
  isAllowedSecFilingUrl,
  FilingSummaryRateLimitError,
  FilingSummaryUpstreamError,
  loadFilingSummary,
  resolveGeminiModel,
} from '../../src/lib/filingSummary.js'
import type { FilingSummaryRequest } from '../../src/types/filingSummary.js'

const SUCCESS_HEADERS = {
  'Cache-Control': 'public, max-age=0',
  'Vercel-CDN-Cache-Control':
    'max-age=3600, stale-while-revalidate=86400',
}

const ALLOWED_BODY_KEYS = new Set([
  'filingUrl',
  'form',
  'ticker',
  'companyName',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseRequestBody(value: unknown): FilingSummaryRequest | null {
  if (
    !isRecord(value) ||
    Object.keys(value).some((key) => !ALLOWED_BODY_KEYS.has(key)) ||
    !isAllowedSecFilingUrl(value.filingUrl)
  ) {
    return null
  }

  for (const key of ['form', 'ticker', 'companyName'] as const) {
    const field = value[key]
    if (field !== undefined && typeof field !== 'string') return null
  }

  return {
    filingUrl: value.filingUrl,
    ...(typeof value.form === 'string' ? { form: value.form } : {}),
    ...(typeof value.ticker === 'string' ? { ticker: value.ticker } : {}),
    ...(typeof value.companyName === 'string'
      ? { companyName: value.companyName }
      : {}),
  }
}

function errorResponse(
  message: string,
  status: number,
  headers: HeadersInit = {},
): Response {
  return Response.json(
    { error: message },
    {
      status,
      headers: { 'Cache-Control': 'no-store', ...headers },
    },
  )
}

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'POST') {
      return errorResponse(
        'This endpoint only supports POST requests.',
        405,
        { Allow: 'POST' },
      )
    }

    let rawBody: unknown
    try {
      rawBody = await request.json()
    } catch {
      return errorResponse('Invalid JSON request body.', 400)
    }

    const body = parseRequestBody(rawBody)
    if (!body) {
      return errorResponse('Invalid request body or SEC filing URL.', 400)
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim()
    if (!apiKey) {
      return errorResponse(
        'AI summaries are not configured on this server.',
        503,
      )
    }

    const userAgent = process.env.SEC_USER_AGENT?.trim()
    if (!userAgent) {
      return errorResponse(
        'Server configuration is missing SEC_USER_AGENT.',
        500,
      )
    }

    let model: string
    try {
      model = resolveGeminiModel(process.env.GEMINI_MODEL)
    } catch {
      return errorResponse(
        'Server configuration has an invalid GEMINI_MODEL.',
        500,
      )
    }

    try {
      const summary = await loadFilingSummary(userAgent, apiKey, body, model)
      return Response.json(summary, { headers: SUCCESS_HEADERS })
    } catch (error) {
      if (error instanceof FilingSummaryRateLimitError) {
        return errorResponse(
          'Filing summary provider rate limit reached.',
          429,
          { 'Retry-After': String(error.retryAfterSeconds) },
        )
      }

      return errorResponse(
        error instanceof FilingSummaryUpstreamError
          ? error.message
          : 'Unable to summarize SEC filing.',
        502,
      )
    }
  },
}

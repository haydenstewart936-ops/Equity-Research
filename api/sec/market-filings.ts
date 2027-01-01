import { SecMultiCompanyRateLimitError } from '../../src/lib/secMultiCompany.js'
import {
  loadSecMarketFilings,
  SEC_MARKET_FILING_FORMS,
  SecMarketFilingsRateLimitError,
  type SecMarketFilingForm,
} from '../../src/lib/secMarketFilings.js'
import type { SecFilingsFeedResponse } from '../../src/types/secFilings.js'

const SUCCESS_HEADERS = {
  'Cache-Control': 'public, max-age=0',
  'Vercel-CDN-Cache-Control':
    'max-age=900, stale-while-revalidate=3600',
}

function isMarketFilingForm(value: string): value is SecMarketFilingForm {
  return (SEC_MARKET_FILING_FORMS as readonly string[]).includes(value)
}

function queryOptions(url: URL):
  | { valid: false }
  | { valid: true; form?: SecMarketFilingForm; limit: number } {
  for (const key of url.searchParams.keys()) {
    if (key !== 'form' && key !== 'limit') return { valid: false }
  }

  const formValues = url.searchParams.getAll('form')
  const limitValues = url.searchParams.getAll('limit')
  if (formValues.length > 1 || limitValues.length > 1) {
    return { valid: false }
  }

  const form = formValues[0]
  if (form !== undefined && !isMarketFilingForm(form)) {
    return { valid: false }
  }

  const rawLimit = limitValues[0]
  let limit = 40
  if (rawLimit !== undefined) {
    if (!/^[1-9]\d*$/.test(rawLimit)) return { valid: false }
    limit = Number(rawLimit)
    if (!Number.isSafeInteger(limit) || limit > 100) {
      return { valid: false }
    }
  }

  return {
    valid: true,
    ...(form === undefined ? {} : { form }),
    limit,
  }
}

function errorResponse(
  message: string,
  status: number,
  headers: HeadersInit = {},
): Response {
  return Response.json(
    { error: message },
    { status, headers: { 'Cache-Control': 'no-store', ...headers } },
  )
}

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'GET') {
      return errorResponse(
        'This endpoint only supports GET requests.',
        405,
        { Allow: 'GET' },
      )
    }

    const options = queryOptions(new URL(request.url))
    if (!options.valid) {
      return errorResponse('Invalid form or limit query parameter.', 400)
    }

    const userAgent = process.env.SEC_USER_AGENT?.trim()
    if (!userAgent) {
      return errorResponse(
        'Server configuration is missing SEC_USER_AGENT.',
        500,
      )
    }

    try {
      const filings = await loadSecMarketFilings(
        userAgent,
        options.form ? { form: options.form } : undefined,
      )
      const body: SecFilingsFeedResponse = {
        filings: filings
          .filter((filing) => !options.form || filing.form === options.form)
          .slice(0, options.limit),
      }
      return Response.json(body, { headers: SUCCESS_HEADERS })
    } catch (error) {
      if (
        error instanceof SecMarketFilingsRateLimitError ||
        error instanceof SecMultiCompanyRateLimitError
      ) {
        return errorResponse(
          'SEC rate limit reached. Try again later.',
          429,
          { 'Retry-After': String(error.retryAfterSeconds) },
        )
      }

      return errorResponse('Unable to load SEC market filings.', 502)
    }
  },
}

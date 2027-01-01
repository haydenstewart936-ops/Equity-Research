import { safeSecFilingUrl, parseRetryAfterHeader } from './secIncomeStatement'
import type {
  FilingSummaryRequest,
  FilingSummaryResponse,
} from '../types/filingSummary'

export type FilingSummaryClientResult = Pick<
  FilingSummaryResponse,
  'summary' | 'keyPoints' | 'truncated' | 'generatedAt' | 'model'
>

export type FilingSummaryErrorKind =
  | 'unconfigured'
  | 'rate-limit'
  | 'http'
  | 'network'
  | 'invalid'

export class FilingSummaryError extends Error {
  readonly kind: FilingSummaryErrorKind
  readonly status: number | null
  readonly retryAfterSeconds: number | null

  constructor(
    kind: FilingSummaryErrorKind,
    message: string,
    options: { status?: number | null; retryAfterSeconds?: number | null } = {},
  ) {
    super(message)
    this.name = 'FilingSummaryError'
    this.kind = kind
    this.status = options.status ?? null
    this.retryAfterSeconds = options.retryAfterSeconds ?? null
  }
}

export interface SummarizeFilingOptions {
  fetchImpl?: typeof fetch
  signal?: AbortSignal
  nowMs?: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function hasDotSegments(path: string): boolean {
  let decodedPath = path
  for (let depth = 0; depth < 6; depth += 1) {
    if (
      decodedPath.includes('\\') ||
      decodedPath.split('/').some((segment) => segment === '.' || segment === '..')
    ) {
      return true
    }

    let nextPath: string
    try {
      nextPath = decodeURIComponent(decodedPath)
    } catch {
      return true
    }
    if (nextPath === decodedPath) return false
    decodedPath = nextPath
  }
  return true
}

function validateFilingUrl(value: string): string | null {
  const safeUrl = safeSecFilingUrl(value)
  if (!safeUrl) return null

  const rawUrl = value.match(
    /^https:\/\/([^/?#]+)(\/[^?#]*)?(?:[?#][\s\S]*)?$/i,
  )
  if (!rawUrl) return null

  const authority = rawUrl[1]
  const rawPath = rawUrl[2] ?? '/'
  if (
    authority.includes('@') ||
    authority.includes(':') ||
    !rawPath.startsWith('/Archives/edgar/data/') ||
    hasDotSegments(rawPath)
  ) {
    return null
  }

  try {
    const parsed = new URL(safeUrl)
    if (
      parsed.username ||
      parsed.password ||
      parsed.port ||
      !parsed.pathname.startsWith('/Archives/edgar/data/') ||
      hasDotSegments(parsed.pathname)
    ) {
      return null
    }
    return parsed.toString()
  } catch {
    return null
  }
}

function isFilingSummaryResponse(
  value: unknown,
): value is FilingSummaryClientResult {
  return (
    isRecord(value) &&
    typeof value.summary === 'string' &&
    value.summary.trim().length > 0 &&
    isStringArray(value.keyPoints) &&
    typeof value.truncated === 'boolean' &&
    typeof value.generatedAt === 'string' &&
    typeof value.model === 'string'
  )
}

export async function summarizeFiling(
  input: FilingSummaryRequest,
  options: SummarizeFilingOptions = {},
): Promise<FilingSummaryClientResult> {
  const filingUrl =
    typeof input?.filingUrl === 'string'
      ? validateFilingUrl(input.filingUrl)
      : null
  if (!filingUrl) {
    throw new FilingSummaryError('invalid', 'Invalid SEC filing URL.')
  }

  const fetchImpl = options.fetchImpl ?? fetch
  let response: Response
  try {
    response = await fetchImpl('/api/sec/summarize-filing', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        filingUrl,
        ...(input.form === undefined ? {} : { form: input.form }),
        ...(input.ticker === undefined ? {} : { ticker: input.ticker }),
        ...(input.companyName === undefined
          ? {}
          : { companyName: input.companyName }),
      }),
      signal: options.signal,
    })
  } catch {
    throw new FilingSummaryError(
      'network',
      'Unable to reach the filing summary service.',
    )
  }

  if (response.status === 503) {
    throw new FilingSummaryError(
      'unconfigured',
      'AI summaries are not configured on this server.',
      { status: 503 },
    )
  }
  if (response.status === 429) {
    throw new FilingSummaryError(
      'rate-limit',
      'AI summary rate limit reached. Try again shortly.',
      {
        status: 429,
        retryAfterSeconds: parseRetryAfterHeader(
          response.headers.get('Retry-After'),
          options.nowMs,
        ),
      },
    )
  }
  if (!response.ok) {
    throw new FilingSummaryError(
      'http',
      `Filing summary request failed (HTTP ${response.status}).`,
      { status: response.status },
    )
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new FilingSummaryError(
      'invalid',
      'The filing summary service returned invalid JSON.',
      { status: response.status },
    )
  }

  if (!isFilingSummaryResponse(payload)) {
    throw new FilingSummaryError(
      'invalid',
      'The filing summary response did not match the expected format.',
      { status: response.status },
    )
  }

  return {
    summary: payload.summary,
    keyPoints: payload.keyPoints,
    truncated: payload.truncated,
    generatedAt: payload.generatedAt,
    model: payload.model,
  }
}

import type {
  SecAaplIncomeStatementResponse,
  SecAnnualIncomeStatement,
  SecIncomeStatementSource,
  SecIncomeStatementValue,
} from '../types/sec'

export type SecDisplayUnit = 'billions' | 'millions'

export type SecFetchErrorKind =
  | 'rate-limit'
  | 'http'
  | 'network'
  | 'invalid-response'

export class SecFetchError extends Error {
  readonly kind: SecFetchErrorKind
  readonly status: number | null
  readonly retryAfterSeconds: number | null

  constructor(
    message: string,
    kind: SecFetchErrorKind,
    options: { status?: number | null; retryAfterSeconds?: number | null } = {},
  ) {
    super(message)
    this.name = 'SecFetchError'
    this.kind = kind
    this.status = options.status ?? null
    this.retryAfterSeconds = options.retryAfterSeconds ?? null
  }
}

export interface SecMetricCell {
  fiscalYear: number
  periodEnd: string
  periodEndLabel: string
  value: number | null
  formattedValue: string
  unit: 'USD' | null
  source: SecIncomeStatementSource | null
  safeFilingUrl: string | null
}

export interface SecMetricRow {
  id: 'revenue' | 'operatingIncome' | 'netIncome'
  label: string
  description: string
  isHighlight: boolean
  cells: SecMetricCell[]
}

export interface SecFilingLink {
  key: string
  fiscalYear: number
  periodLabel: string
  form: '10-K' | '10-K/A'
  filed: string
  filedLabel: string
  accessionNumber: string
  filingUrl: string
  metrics: string[]
}

export interface MappedSecIncomeStatement {
  ticker: 'AAPL'
  cik: '0000320193'
  companyName: string
  fiscalYears: Array<{
    fiscalYear: number
    fiscalYearLabel: string
    periodEnd: string
    periodEndLabel: string
  }>
  rows: SecMetricRow[]
  filings: SecFilingLink[]
}

const billionsFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const millionsFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
})

const utcDateFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
})

const METRIC_DEFINITIONS: ReadonlyArray<{
  id: 'revenue' | 'operatingIncome' | 'netIncome'
  label: string
  description: string
  isHighlight: boolean
}> = [
  {
    id: 'revenue',
    label: 'Revenue',
    description: 'Total sales earned during the fiscal year.',
    isHighlight: false,
  },
  {
    id: 'operatingIncome',
    label: 'Operating income',
    description:
      'Profit from core business operations before interest and income taxes.',
    isHighlight: false,
  },
  {
    id: 'netIncome',
    label: 'Net income',
    description:
      'Bottom-line profit after all expenses, interest, and income taxes.',
    isHighlight: true,
  },
]

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

export function formatSecUsd(
  value: number | null | undefined,
  unit: SecDisplayUnit = 'billions',
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'Unavailable'
  }

  const divisor = unit === 'billions' ? 1_000_000_000 : 1_000_000
  const suffix = unit === 'billions' ? 'B' : 'M'
  const formatter = unit === 'billions' ? billionsFormatter : millionsFormatter

  const scaled = Math.abs(value) / divisor
  const formattedNumber = formatter.format(scaled)
  const numericDisplay = Number(formattedNumber.replaceAll(',', ''))
  const isNegative = value < 0 && numericDisplay > 0

  return isNegative
    ? `($${formattedNumber}${suffix})`
    : `$${formattedNumber}${suffix}`
}

export function formatSecDate(isoDate: string | null | undefined): string {
  if (!isoDate) return 'Unavailable'

  const match = ISO_DATE_PATTERN.exec(isoDate.trim())
  if (!match) return 'Unavailable'

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return 'Unavailable'
  }

  return utcDateFormatter.format(date)
}

export function formatSecPeriodRange(
  start: string | null | undefined,
  end: string | null | undefined,
): string {
  const startLabel = formatSecDate(start)
  const endLabel = formatSecDate(end)

  if (startLabel === 'Unavailable' && endLabel === 'Unavailable') {
    return 'Unavailable'
  }

  if (startLabel === 'Unavailable') return `Ended ${endLabel}`
  if (endLabel === 'Unavailable') return `Started ${startLabel}`

  return `${startLabel} – ${endLabel}`
}

export function safeSecFilingUrl(url: string | null | undefined): string | null {
  if (!url) return null

  try {
    const parsed = new URL(url)
    const isSecHost =
      parsed.hostname === 'www.sec.gov' || parsed.hostname === 'sec.gov'
    if (parsed.protocol !== 'https:' || !isSecHost) return null
    return parsed.toString()
  } catch {
    return null
  }
}

export function parseRetryAfterHeader(
  header: string | null,
  nowMs: number = Date.now(),
): number | null {
  if (!header) return null

  const trimmed = header.trim()
  if (!trimmed) return null

  const seconds = Number(trimmed)
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.ceil(seconds)
  }

  const retryDateMs = Date.parse(trimmed)
  if (Number.isFinite(retryDateMs)) {
    return Math.max(0, Math.ceil((retryDateMs - nowMs) / 1000))
  }

  return null
}

function isValidIncomeStatementResponse(
  data: unknown,
): data is SecAaplIncomeStatementResponse {
  if (!data || typeof data !== 'object') return false
  const record = data as Record<string, unknown>
  return (
    record.ticker === 'AAPL' &&
    record.cik === '0000320193' &&
    typeof record.companyName === 'string' &&
    Array.isArray(record.years)
  )
}

function mapMetricCell(
  year: SecAnnualIncomeStatement,
  metricValue: SecIncomeStatementValue,
  unit: SecDisplayUnit,
): SecMetricCell {
  const safeUrl = safeSecFilingUrl(metricValue.source?.filingUrl)
  const rawValue = metricValue.value

  return {
    fiscalYear: year.fiscalYear,
    periodEnd: year.periodEnd,
    periodEndLabel: formatSecDate(year.periodEnd),
    value: rawValue,
    formattedValue: formatSecUsd(rawValue, unit),
    unit: metricValue.unit,
    source: metricValue.source,
    safeFilingUrl: safeUrl,
  }
}

export function mapSecIncomeStatement(
  response: SecAaplIncomeStatementResponse,
  unit: SecDisplayUnit = 'billions',
): MappedSecIncomeStatement {
  const sortedYears = [...response.years]
    .sort((left, right) => left.periodEnd.localeCompare(right.periodEnd))
    .slice(-5)

  const fiscalYears = sortedYears.map((year) => ({
    fiscalYear: year.fiscalYear,
    fiscalYearLabel: `FY${year.fiscalYear}`,
    periodEnd: year.periodEnd,
    periodEndLabel: formatSecDate(year.periodEnd),
  }))

  const rows: SecMetricRow[] = METRIC_DEFINITIONS.map((metric) => ({
    id: metric.id,
    label: metric.label,
    description: metric.description,
    isHighlight: metric.isHighlight,
    cells: sortedYears.map((year) =>
      mapMetricCell(year, year[metric.id], unit),
    ),
  }))

  const filingsByKey = new Map<string, SecFilingLink>()
  for (const year of sortedYears) {
    for (const metric of METRIC_DEFINITIONS) {
      const source = year[metric.id].source
      const safeUrl = safeSecFilingUrl(source?.filingUrl)
      if (!source || !safeUrl) continue

      const key = `${year.fiscalYear}-${source.accessionNumber}`
      const existing = filingsByKey.get(key)
      if (existing) {
        if (!existing.metrics.includes(metric.label)) {
          existing.metrics.push(metric.label)
        }
        continue
      }

      filingsByKey.set(key, {
        key,
        fiscalYear: year.fiscalYear,
        periodLabel: formatSecPeriodRange(source.period.start, source.period.end),
        form: source.form,
        filed: source.filed,
        filedLabel: formatSecDate(source.filed),
        accessionNumber: source.accessionNumber,
        filingUrl: safeUrl,
        metrics: [metric.label],
      })
    }
  }

  return {
    ticker: response.ticker,
    cik: response.cik,
    companyName: response.companyName,
    fiscalYears,
    rows,
    filings: [...filingsByKey.values()].sort(
      (left, right) =>
        right.fiscalYear - left.fiscalYear ||
        right.filed.localeCompare(left.filed),
    ),
  }
}

async function readErrorMessage(response: Response): Promise<string | null> {
  try {
    const body = (await response.json()) as { error?: unknown }
    return typeof body.error === 'string' && body.error.trim()
      ? body.error.trim()
      : null
  } catch {
    return null
  }
}

export interface FetchSecIncomeStatementOptions {
  fetchImpl?: typeof fetch
  signal?: AbortSignal
  nowMs?: number
}

export async function fetchAaplIncomeStatement(
  options: FetchSecIncomeStatementOptions = {},
): Promise<SecAaplIncomeStatementResponse> {
  const fetchImpl = options.fetchImpl ?? fetch
  let response: Response

  try {
    response = await fetchImpl('/api/aapl/income-statement', {
      headers: { Accept: 'application/json' },
      signal: options.signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error
    }
    throw new SecFetchError(
      'Unable to reach the Apple SEC EDGAR endpoint. Check your connection and try again.',
      'network',
    )
  }

  if (response.status === 429) {
    const retryAfterSeconds = parseRetryAfterHeader(
      response.headers.get('Retry-After'),
      options.nowMs,
    )
    const serverMessage = await readErrorMessage(response)
    throw new SecFetchError(
      serverMessage ?? 'SEC rate limit reached. Try again later.',
      'rate-limit',
      { status: 429, retryAfterSeconds },
    )
  }

  if (!response.ok) {
    const serverMessage = await readErrorMessage(response)
    throw new SecFetchError(
      serverMessage ??
        `Unable to load Apple SEC income statement data (HTTP ${response.status}).`,
      'http',
      { status: response.status },
    )
  }

  let data: unknown
  try {
    data = await response.json()
  } catch {
    throw new SecFetchError(
      'Received an unexpected response from /api/aapl/income-statement instead of SEC filing JSON.',
      'invalid-response',
      { status: response.status },
    )
  }

  if (!isValidIncomeStatementResponse(data)) {
    throw new SecFetchError(
      'The SEC EDGAR response did not match the expected Apple income statement format.',
      'invalid-response',
      { status: response.status },
    )
  }

  return data
}

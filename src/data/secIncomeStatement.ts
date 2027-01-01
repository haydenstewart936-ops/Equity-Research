import {
  scaleUsdOrNull,
  sortRecentYears,
  type SecDisplayUnit,
} from './secShared'
import type {
  SecAaplIncomeStatementResponse,
  SecAnnualIncomeStatement,
  SecIncomeStatementSource,
  SecIncomeStatementValue,
  SecShareCountValue,
} from '../types/sec'

export type { SecDisplayUnit }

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

export interface SecIncomeStatementChartPoint {
  fiscalYear: number
  fiscalYearLabel: string
  periodEndLabel: string
  revenue: number | null
  operatingIncome: number | null
  netIncome: number | null
}

export interface SecRatioCell {
  fiscalYear: number
  periodEnd: string
  value: number | null
  formattedValue: string
}

export interface SecMetricRatioRow {
  id: 'yoyRevenueGrowth' | 'operatingMargin' | 'netProfitMargin'
  label: string
  description: string
  cells: SecRatioCell[]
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

const percentFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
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

export function formatScaledSecUsd(
  value: number | null | undefined,
  unit: SecDisplayUnit = 'billions',
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'Unavailable'
  }

  const suffix = unit === 'billions' ? 'B' : 'M'
  const formatter = unit === 'billions' ? billionsFormatter : millionsFormatter

  const formattedNumber = formatter.format(Math.abs(value))
  const numericDisplay = Number(formattedNumber.replaceAll(',', ''))
  const isNegative = value < 0 && numericDisplay > 0

  return isNegative
    ? `($${formattedNumber}${suffix})`
    : `$${formattedNumber}${suffix}`
}

export function formatSecUsd(
  value: number | null | undefined,
  unit: SecDisplayUnit = 'billions',
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'Unavailable'
  }

  const divisor = unit === 'billions' ? 1_000_000_000 : 1_000_000
  return formatScaledSecUsd(value / divisor, unit)
}

export function formatSecPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'Unavailable'
  }

  const percentValue = Math.abs(value) * 100
  const formattedNumber = percentFormatter.format(percentValue)
  const numericDisplay = Number(formattedNumber.replaceAll(',', ''))
  const isNegative = value < 0 && numericDisplay > 0

  return isNegative ? `-${formattedNumber}%` : `${formattedNumber}%`
}

// These income-statement ratios can be unified with src/lib/financialRatios.ts
// once all 3 SEC statements exist.
function calculateSecRatio(
  numerator: number | null | undefined,
  denominator: number | null | undefined,
): { value: number | null; formattedValue: string } {
  if (
    numerator === null ||
    numerator === undefined ||
    denominator === null ||
    denominator === undefined ||
    !Number.isFinite(numerator) ||
    !Number.isFinite(denominator)
  ) {
    return { value: null, formattedValue: 'Unavailable' }
  }

  if (denominator <= 0) {
    return { value: null, formattedValue: 'Not meaningful' }
  }

  const ratio = numerator / denominator
  return { value: ratio, formattedValue: formatSecPercent(ratio) }
}

export function calculateSecMarginsAndGrowth(
  response: SecAaplIncomeStatementResponse,
): SecMetricRatioRow[] {
  const sortedYears = sortRecentYears(response.years)

  return [
    {
      id: 'yoyRevenueGrowth',
      label: 'YoY revenue growth',
      description:
        'Percentage change in revenue compared with the prior fiscal year.',
      cells: sortedYears.map((year, index) => {
        const currentRevenue = year.revenue.value
        const priorRevenue = index > 0 ? sortedYears[index - 1].revenue.value : null

        if (index === 0 || currentRevenue === null || priorRevenue === null) {
          return {
            fiscalYear: year.fiscalYear,
            periodEnd: year.periodEnd,
            value: null,
            formattedValue: 'Unavailable',
          }
        }

        const result = calculateSecRatio(
          currentRevenue - priorRevenue,
          priorRevenue,
        )
        return {
          fiscalYear: year.fiscalYear,
          periodEnd: year.periodEnd,
          ...result,
        }
      }),
    },
    {
      id: 'operatingMargin',
      label: 'Operating margin',
      description: 'Operating income divided by revenue.',
      cells: sortedYears.map((year) => ({
        fiscalYear: year.fiscalYear,
        periodEnd: year.periodEnd,
        ...calculateSecRatio(year.operatingIncome.value, year.revenue.value),
      })),
    },
    {
      id: 'netProfitMargin',
      label: 'Net profit margin',
      description: 'Net income divided by revenue.',
      cells: sortedYears.map((year) => ({
        fiscalYear: year.fiscalYear,
        periodEnd: year.periodEnd,
        ...calculateSecRatio(year.netIncome.value, year.revenue.value),
      })),
    },
  ]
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

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

export function isValidSecSource(source: unknown): source is SecIncomeStatementSource {
  if (!isPlainObject(source)) return false
  if (
    !isNonEmptyString(source.tag) ||
    (source.form !== '10-K' && source.form !== '10-K/A') ||
    !isNonEmptyString(source.accessionNumber) ||
    !isNonEmptyString(source.filed) ||
    !isNonEmptyString(source.filingUrl) ||
    !isPlainObject(source.period)
  ) {
    return false
  }

  return (
    isNonEmptyString(source.period.start) && isNonEmptyString(source.period.end)
  )
}

function isValidMetricValue(metric: unknown): metric is SecIncomeStatementValue {
  if (!isPlainObject(metric)) return false

  const { value, unit, source } = metric
  if (value === null) {
    return (
      (unit === null || unit === 'USD') &&
      (source === null || isValidSecSource(source))
    )
  }

  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return false
  }

  if (unit !== 'USD') {
    return false
  }

  return source === null || isValidSecSource(source)
}

function isValidShareCountValue(
  metric: unknown,
): metric is SecShareCountValue {
  if (!isPlainObject(metric)) return false

  const { value, unit, source } = metric
  if (value === null) {
    return (
      (unit === null || unit === 'shares') &&
      (source === null || isValidSecSource(source))
    )
  }

  if (typeof value !== 'number' || !Number.isFinite(value) || unit !== 'shares') {
    return false
  }

  return source === null || isValidSecSource(source)
}

function isValidYearRow(year: unknown): year is SecAnnualIncomeStatement {
  if (!isPlainObject(year)) return false

  return (
    typeof year.fiscalYear === 'number' &&
    Number.isInteger(year.fiscalYear) &&
    isNonEmptyString(year.periodEnd) &&
    formatSecDate(year.periodEnd) !== 'Unavailable' &&
    isValidMetricValue(year.revenue) &&
    isValidMetricValue(year.operatingIncome) &&
    isValidMetricValue(year.netIncome) &&
    (year.weightedAverageDilutedShares === undefined ||
      isValidShareCountValue(year.weightedAverageDilutedShares))
  )
}

function isValidIncomeStatementResponse(
  data: unknown,
): data is SecAaplIncomeStatementResponse {
  if (!isPlainObject(data)) return false
  return (
    data.ticker === 'AAPL' &&
    data.cik === '0000320193' &&
    isNonEmptyString(data.companyName) &&
    Array.isArray(data.years) &&
    data.years.every(isValidYearRow)
  )
}

export function buildSecChartData(
  response: SecAaplIncomeStatementResponse,
  unit: SecDisplayUnit = 'billions',
): SecIncomeStatementChartPoint[] {
  const sortedYears = sortRecentYears(response.years)

  return sortedYears.map((year) => ({
    fiscalYear: year.fiscalYear,
    fiscalYearLabel: `FY${year.fiscalYear}`,
    periodEndLabel: formatSecDate(year.periodEnd),
    revenue: scaleUsdOrNull(year.revenue.value, unit),
    operatingIncome: scaleUsdOrNull(year.operatingIncome.value, unit),
    netIncome: scaleUsdOrNull(year.netIncome.value, unit),
  }))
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
  const sortedYears = sortRecentYears(response.years)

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

      const periodLabel = formatSecPeriodRange(
        source.period.start,
        source.period.end,
      )
      const key = `${year.fiscalYear}-${source.accessionNumber}-${source.period.start}-${source.period.end}`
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
        periodLabel,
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
        right.filed.localeCompare(left.filed) ||
        left.periodLabel.localeCompare(right.periodLabel) ||
        left.accessionNumber.localeCompare(right.accessionNumber),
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

export interface FetchSecOptions {
  fetchImpl?: typeof fetch
  signal?: AbortSignal
  nowMs?: number
}

export type FetchSecIncomeStatementOptions = FetchSecOptions

export async function fetchSecJson<T>(
  endpoint: string,
  statementLabel: string,
  isValid: (data: unknown) => data is T,
  options: FetchSecOptions = {},
): Promise<T> {
  const fetchImpl = options.fetchImpl ?? fetch
  let response: Response

  try {
    response = await fetchImpl(endpoint, {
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
        `Unable to load Apple SEC ${statementLabel} data (HTTP ${response.status}).`,
      'http',
      { status: response.status },
    )
  }

  let data: unknown
  try {
    data = await response.json()
  } catch {
    throw new SecFetchError(
      `Received an unexpected response from ${endpoint} instead of SEC filing JSON.`,
      'invalid-response',
      { status: response.status },
    )
  }

  if (!isValid(data)) {
    throw new SecFetchError(
      `The SEC EDGAR response did not match the expected Apple ${statementLabel} format.`,
      'invalid-response',
      { status: response.status },
    )
  }

  return data
}

export async function fetchAaplIncomeStatement(
  options: FetchSecIncomeStatementOptions = {},
): Promise<SecAaplIncomeStatementResponse> {
  return fetchSecJson(
    '/api/aapl/income-statement',
    'income statement',
    isValidIncomeStatementResponse,
    options,
  )
}

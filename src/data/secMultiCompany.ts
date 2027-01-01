import {
  fetchSecJson,
  formatSecDate,
  isNonEmptyString,
  isPlainObject,
  type FetchSecOptions,
} from './secIncomeStatement'
import type {
  SecAaplIncomeStatementResponse,
  SecIncomeStatementValue,
} from '../types/sec'
import type {
  SecMultiCompanyIncomeStatementResponse,
  SecMultiCompanySource,
  SecMultiCompanyValue,
  SecTickerSearchMatch,
} from '../types/secMultiCompany'

export const SEC_SEARCH_MIN_QUERY_LENGTH = 2
export const SEC_SEARCH_DEBOUNCE_MS = 350

const ROUTE_TICKER_PATTERN = /^[A-Z0-9][A-Z0-9.-]{0,11}$/

export function shouldRunSecSearch(query: string): boolean {
  return query.trim().length >= SEC_SEARCH_MIN_QUERY_LENGTH
}

export function normalizeSecRouteTicker(
  rawTicker: string | undefined,
): string | null {
  if (!rawTicker) return null
  const normalized = rawTicker.trim().toUpperCase()
  return ROUTE_TICKER_PATTERN.test(normalized) ? normalized : null
}

function isValidTickerSearchMatch(entry: unknown): entry is SecTickerSearchMatch {
  if (!isPlainObject(entry)) return false
  return (
    isNonEmptyString(entry.ticker) &&
    isNonEmptyString(entry.cik) &&
    isNonEmptyString(entry.title)
  )
}

export function isValidTickerSearchResponse(
  data: unknown,
): data is SecTickerSearchMatch[] {
  return Array.isArray(data) && data.every(isValidTickerSearchMatch)
}

function isValidMultiCompanySource(
  source: unknown,
): source is SecMultiCompanySource {
  if (!isPlainObject(source)) return false
  return (
    isNonEmptyString(source.tag) &&
    (source.form === '10-K' || source.form === '10-K/A') &&
    isNonEmptyString(source.accessionNumber) &&
    isNonEmptyString(source.filed) &&
    isNonEmptyString(source.filingUrl) &&
    isNonEmptyString(source.periodStart) &&
    formatSecDate(source.periodStart) !== 'Unavailable' &&
    isNonEmptyString(source.periodEnd) &&
    formatSecDate(source.periodEnd) !== 'Unavailable'
  )
}

function isValidMultiCompanyValue(
  metric: unknown,
): metric is SecMultiCompanyValue {
  if (!isPlainObject(metric)) return false

  const { value, unit, source } = metric
  if (value === null) {
    return (
      (unit === null || unit === 'USD') &&
      (source === null || isValidMultiCompanySource(source))
    )
  }

  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return false
  }

  if (unit !== 'USD') {
    return false
  }

  return source === null || isValidMultiCompanySource(source)
}

function isValidMultiCompanyYear(year: unknown): boolean {
  if (!isPlainObject(year)) return false
  return (
    typeof year.fiscalYear === 'number' &&
    Number.isInteger(year.fiscalYear) &&
    isNonEmptyString(year.periodEnd) &&
    formatSecDate(year.periodEnd) !== 'Unavailable' &&
    isValidMultiCompanyValue(year.revenue) &&
    isValidMultiCompanyValue(year.operatingIncome) &&
    isValidMultiCompanyValue(year.netIncome)
  )
}

export function isValidMultiCompanyIncomeStatementResponse(
  data: unknown,
): data is SecMultiCompanyIncomeStatementResponse {
  if (!isPlainObject(data)) return false
  return (
    isNonEmptyString(data.ticker) &&
    isNonEmptyString(data.cik) &&
    isNonEmptyString(data.companyName) &&
    Array.isArray(data.years) &&
    data.years.every(isValidMultiCompanyYear)
  )
}

function adaptValue(metric: SecMultiCompanyValue): SecIncomeStatementValue {
  if (!metric.source) {
    return {
      value: metric.value,
      unit: metric.unit,
      source: null,
    }
  }

  return {
    value: metric.value,
    unit: metric.unit,
    source: {
      tag: metric.source.tag,
      form: metric.source.form,
      accessionNumber: metric.source.accessionNumber,
      filed: metric.source.filed,
      filingUrl: metric.source.filingUrl,
      period: {
        start: metric.source.periodStart,
        end: metric.source.periodEnd,
      },
    },
  }
}

// Adapts flat periodStart/periodEnd sources into SecIncomeStatementTable's
// nested period shape without altering src/types/sec.ts or duplicating the UI.
// SecIncomeStatementTable only reads `years`, while SecTickerPage renders the
// real ticker, CIK, and companyName from the original response.
export function adaptMultiCompanyIncomeStatement(
  response: SecMultiCompanyIncomeStatementResponse,
): SecAaplIncomeStatementResponse {
  return {
    ticker: 'AAPL',
    cik: '0000320193',
    companyName: response.companyName,
    years: response.years.map((year) => ({
      fiscalYear: year.fiscalYear,
      periodEnd: year.periodEnd,
      revenue: adaptValue(year.revenue),
      operatingIncome: adaptValue(year.operatingIncome),
      netIncome: adaptValue(year.netIncome),
    })),
  }
}

export async function searchSecCompanies(
  query: string,
  options: FetchSecOptions = {},
): Promise<SecTickerSearchMatch[]> {
  const trimmed = query.trim()
  if (!shouldRunSecSearch(trimmed)) {
    return []
  }

  return fetchSecJson(
    `/api/sec/search?q=${encodeURIComponent(trimmed)}`,
    'company search',
    isValidTickerSearchResponse,
    options,
  )
}

export async function fetchSecCompanyIncomeStatement(
  ticker: string,
  options: FetchSecOptions = {},
): Promise<SecMultiCompanyIncomeStatementResponse> {
  const normalized = normalizeSecRouteTicker(ticker) ?? ticker.trim().toUpperCase()

  return fetchSecJson(
    `/api/sec/${encodeURIComponent(normalized)}/income-statement`,
    'income statement',
    isValidMultiCompanyIncomeStatementResponse,
    options,
  )
}

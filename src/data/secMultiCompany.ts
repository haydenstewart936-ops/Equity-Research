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
  SecMultiCompanyAnnualBalanceSheet,
  SecMultiCompanyAnnualCashFlow,
  SecMultiCompanyBalanceSheetResponse,
  SecMultiCompanyCashFlowResponse,
  SecMultiCompanyDebtComponent,
  SecMultiCompanyDebtValue,
  SecMultiCompanyInstantSource,
  SecMultiCompanyInstantValue,
  SecMultiCompanyIncomeStatementResponse,
  SecMultiCompanySource,
  SecMultiCompanyValue,
  SecTickerSearchMatch,
  SecMultiCompanyValuationInputsResponse,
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

function isValidMultiCompanyInstantSource(
  source: unknown,
): source is SecMultiCompanyInstantSource {
  if (!isPlainObject(source)) return false
  return (
    isNonEmptyString(source.tag) &&
    (source.form === '10-K' || source.form === '10-K/A') &&
    isNonEmptyString(source.accessionNumber) &&
    isNonEmptyString(source.filed) &&
    isNonEmptyString(source.filingUrl) &&
    isNonEmptyString(source.periodEnd) &&
    formatSecDate(source.periodEnd) !== 'Unavailable' &&
    !('periodStart' in source)
  )
}

function isValidMultiCompanyInstantValue(
  metric: unknown,
): metric is SecMultiCompanyInstantValue {
  if (!isPlainObject(metric)) return false

  const { value, unit, source } = metric
  if (value === null) {
    return (
      (unit === null || unit === 'USD') &&
      (source === null || isValidMultiCompanyInstantSource(source))
    )
  }

  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    unit === 'USD' &&
    (source === null || isValidMultiCompanyInstantSource(source))
  )
}

function isDebtComponentName(
  value: unknown,
): value is SecMultiCompanyDebtComponent['name'] {
  return (
    value === 'shortTermBorrowings' ||
    value === 'debtCurrentIncludingLeases' ||
    value === 'longTermDebtCurrent' ||
    value === 'commercialPaper' ||
    value === 'longTermDebtNoncurrent' ||
    value === 'longTermDebtTotal' ||
    value === 'currentPortionDeduction'
  )
}

function isValidDebtComponent(
  component: unknown,
): component is SecMultiCompanyDebtComponent {
  return (
    isPlainObject(component) &&
    isDebtComponentName(component.name) &&
    typeof component.value === 'number' &&
    Number.isFinite(component.value) &&
    isValidMultiCompanyInstantSource(component.source)
  )
}

function isValidMultiCompanyDebtValue(
  metric: unknown,
): metric is SecMultiCompanyDebtValue {
  return (
    isPlainObject(metric) &&
    isValidMultiCompanyInstantValue(metric) &&
    Array.isArray(metric.components) &&
    metric.components.every(isValidDebtComponent)
  )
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

const BALANCE_SHEET_VALUE_KEYS = [
  'cashAndCashEquivalents',
  'shortTermInvestments',
  'accountsReceivable',
  'inventory',
  'totalCurrentAssets',
  'propertyPlantAndEquipment',
  'goodwill',
  'intangibleAssets',
  'totalAssets',
  'accountsPayable',
  'totalCurrentLiabilities',
  'totalLiabilities',
  'totalShareholdersEquity',
] as const satisfies readonly (keyof SecMultiCompanyAnnualBalanceSheet)[]

function isValidMultiCompanyBalanceSheetYear(
  year: unknown,
): year is SecMultiCompanyAnnualBalanceSheet {
  if (
    !isPlainObject(year) ||
    typeof year.fiscalYear !== 'number' ||
    !Number.isInteger(year.fiscalYear) ||
    !isNonEmptyString(year.periodEnd) ||
    formatSecDate(year.periodEnd) === 'Unavailable'
  ) {
    return false
  }

  return (
    BALANCE_SHEET_VALUE_KEYS.every((key) =>
      isValidMultiCompanyInstantValue(year[key]),
    ) &&
    isValidMultiCompanyDebtValue(year.shortTermDebt) &&
    isValidMultiCompanyDebtValue(year.longTermDebt)
  )
}

export function isValidMultiCompanyBalanceSheetResponse(
  data: unknown,
): data is SecMultiCompanyBalanceSheetResponse {
  if (!isPlainObject(data)) return false
  return (
    isNonEmptyString(data.ticker) &&
    isNonEmptyString(data.cik) &&
    isNonEmptyString(data.companyName) &&
    Array.isArray(data.years) &&
    data.years.every(isValidMultiCompanyBalanceSheetYear)
  )
}

const CASH_FLOW_VALUE_KEYS = [
  'netIncome',
  'depreciationAndAmortization',
  'shareBasedCompensation',
  'operatingCashFlow',
  'capitalExpenditures',
  'investingCashFlow',
  'dividendsPaid',
  'shareRepurchases',
  'financingCashFlow',
  'netChangeInCash',
] as const satisfies readonly (keyof SecMultiCompanyAnnualCashFlow)[]

function isValidMultiCompanyCashFlowYear(
  year: unknown,
): year is SecMultiCompanyAnnualCashFlow {
  if (
    !isPlainObject(year) ||
    typeof year.fiscalYear !== 'number' ||
    !Number.isInteger(year.fiscalYear) ||
    !isNonEmptyString(year.periodEnd) ||
    formatSecDate(year.periodEnd) === 'Unavailable'
  ) {
    return false
  }

  return CASH_FLOW_VALUE_KEYS.every((key) =>
    isValidMultiCompanyValue(year[key]),
  )
}

export function isValidMultiCompanyCashFlowResponse(
  data: unknown,
): data is SecMultiCompanyCashFlowResponse {
  if (!isPlainObject(data)) return false
  return (
    isNonEmptyString(data.ticker) &&
    isNonEmptyString(data.cik) &&
    isNonEmptyString(data.companyName) &&
    Array.isArray(data.years) &&
    data.years.every(isValidMultiCompanyCashFlowYear)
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

function isValidIndustry(data: unknown): boolean {
  return (
    isPlainObject(data) &&
    (data.sicCode === null ||
      (isNonEmptyString(data.sicCode) && /^\d{4}$/.test(data.sicCode))) &&
    (data.sicDescription === null || typeof data.sicDescription === 'string') &&
    (data.dcfEligibility === 'eligible' ||
      data.dcfEligibility === 'bank' ||
      data.dcfEligibility === 'insurer' ||
      data.dcfEligibility === 'reit' ||
      data.dcfEligibility === 'unknown')
  )
}

function isValidDilutedShares(data: unknown): boolean {
  if (!isPlainObject(data)) return false
  const { value, unit, source } = data
  if (value === null) {
    return (
      (unit === null || unit === 'shares') &&
      (source === null || isValidMultiCompanySource(source))
    )
  }
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    unit === 'shares' &&
    (source === null || isValidMultiCompanySource(source))
  )
}

function isValidSharesOutstanding(data: unknown): boolean {
  if (!isPlainObject(data)) return false
  const { value, unit, source } = data
  if (value === null) {
    return (
      (unit === null || unit === 'shares') &&
      (source === null || isValidMultiCompanyInstantSource(source))
    )
  }
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    unit === 'shares' &&
    (source === null || isValidMultiCompanyInstantSource(source))
  )
}

export function isValidMultiCompanyValuationInputsResponse(
  data: unknown,
): data is SecMultiCompanyValuationInputsResponse {
  if (!isPlainObject(data)) return false
  return (
    isNonEmptyString(data.ticker) &&
    isNonEmptyString(data.cik) &&
    isNonEmptyString(data.companyName) &&
    typeof data.fiscalYear === 'number' &&
    Number.isInteger(data.fiscalYear) &&
    isNonEmptyString(data.periodEnd) &&
    formatSecDate(data.periodEnd) !== 'Unavailable' &&
    isValidIndustry(data.industry) &&
    isValidMultiCompanyValue(data.revenue) &&
    isValidMultiCompanyValue(data.operatingIncome) &&
    isValidMultiCompanyValue(data.incomeBeforeTaxes) &&
    isValidMultiCompanyValue(data.incomeTaxExpense) &&
    isValidMultiCompanyValue(data.netIncome) &&
    isValidMultiCompanyValue(data.operatingCashFlow) &&
    isValidMultiCompanyValue(data.capitalExpenditures) &&
    isValidMultiCompanyValue(data.depreciationAndAmortization) &&
    isValidMultiCompanyInstantValue(data.cashAndCashEquivalents) &&
    isValidMultiCompanyInstantValue(data.shortTermInvestments) &&
    isValidMultiCompanyInstantValue(data.noncurrentMarketableSecurities) &&
    isValidMultiCompanyDebtValue(data.shortTermDebt) &&
    isValidMultiCompanyDebtValue(data.longTermDebt) &&
    isValidDilutedShares(data.dilutedShares) &&
    isValidSharesOutstanding(data.sharesOutstanding)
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

export async function fetchSecCompanyBalanceSheet(
  ticker: string,
  options: FetchSecOptions = {},
): Promise<SecMultiCompanyBalanceSheetResponse> {
  const normalized = normalizeSecRouteTicker(ticker) ?? ticker.trim().toUpperCase()

  return fetchSecJson(
    `/api/sec/${encodeURIComponent(normalized)}/balance-sheet`,
    'balance sheet',
    isValidMultiCompanyBalanceSheetResponse,
    options,
  )
}

export async function fetchSecCompanyCashFlow(
  ticker: string,
  options: FetchSecOptions = {},
): Promise<SecMultiCompanyCashFlowResponse> {
  const normalized = normalizeSecRouteTicker(ticker) ?? ticker.trim().toUpperCase()

  return fetchSecJson(
    `/api/sec/${encodeURIComponent(normalized)}/cash-flow`,
    'cash flow statement',
    isValidMultiCompanyCashFlowResponse,
    options,
  )
}

export async function fetchSecCompanyValuationInputs(
  ticker: string,
  options: FetchSecOptions = {},
): Promise<SecMultiCompanyValuationInputsResponse> {
  const normalized = normalizeSecRouteTicker(ticker) ?? ticker.trim().toUpperCase()

  return fetchSecJson(
    `/api/sec/${encodeURIComponent(normalized)}/valuation-inputs`,
    'valuation inputs',
    isValidMultiCompanyValuationInputsResponse,
    options,
  )
}

import {
  formatSecDate,
  formatSecPercent,
  formatSecUsd,
  type SecDisplayUnit,
} from './secIncomeStatement'
import { normalizeSecRouteTicker } from './secMultiCompany'
import { scaleUsdOrNull, sortRecentYears } from './secShared'
import { escapeCsvCell, sanitizeCsvFilename } from '../lib/csvExport'
import type { SecMultiCompanyIncomeStatementResponse } from '../types/secMultiCompany'

export const SEC_COMPARE_QUICK_ADD_TICKERS = [
  'AAPL',
  'MSFT',
  'WMT',
  'NVDA',
] as const

export const SEC_COMPARE_MIN_TICKERS = 2
export const SEC_COMPARE_MAX_TICKERS = 4
export const DEFAULT_SEC_COMPARE_TICKERS = ['AAPL', 'MSFT', 'WMT'] as const

export interface SecCompareMetricValue {
  value: number | null
  formattedValue: string
}

export interface SecCompareCompanySnapshot {
  ticker: string
  cik: string
  companyName: string
  fiscalYear: number | null
  fiscalYearLabel: string
  periodEnd: string | null
  periodEndLabel: string
  revenue: SecCompareMetricValue
  operatingIncome: SecCompareMetricValue
  netIncome: SecCompareMetricValue
  yoyRevenueGrowth: SecCompareMetricValue
  operatingMargin: SecCompareMetricValue
  netProfitMargin: SecCompareMetricValue
  operatingMarginPercent: number | null
  netMarginPercent: number | null
}

export interface SecCompareMarginChartPoint {
  ticker: string
  companyName: string
  periodEndLabel: string
  operatingMarginPercent: number | null
  netMarginPercent: number | null
}

export interface SecCompareRevenueChartPoint {
  ticker: string
  companyName: string
  fiscalYearLabel: string
  periodEndLabel: string
  revenue: number | null
}

export function parseCompareTickersParam(raw: string | null): string[] {
  if (!raw) return []

  const seen = new Set<string>()
  const tickers: string[] = []
  for (const part of raw.split(',')) {
    const normalized = normalizeSecRouteTicker(part)
    if (!normalized || seen.has(normalized)) continue
    seen.add(normalized)
    tickers.push(normalized)
    if (tickers.length >= SEC_COMPARE_MAX_TICKERS) break
  }

  return tickers
}

export function formatCompareTickersParam(
  tickers: ReadonlyArray<string>,
): string {
  const seen = new Set<string>()
  const clean: string[] = []
  for (const ticker of tickers) {
    const normalized = normalizeSecRouteTicker(ticker)
    if (!normalized || seen.has(normalized)) continue
    seen.add(normalized)
    clean.push(normalized)
    if (clean.length >= SEC_COMPARE_MAX_TICKERS) break
  }
  return clean.join(',')
}

function ratioMetric(
  numerator: number | null | undefined,
  denominator: number | null | undefined,
): SecCompareMetricValue {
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

function toChartPercentOrNull(ratio: number | null): number | null {
  if (ratio === null || !Number.isFinite(ratio)) return null
  const rounded = Math.round(ratio * 1000) / 10
  return rounded === 0 ? 0 : rounded
}

export function extractLatestCompareMetrics(
  response: SecMultiCompanyIncomeStatementResponse,
  unit: SecDisplayUnit = 'billions',
): SecCompareCompanySnapshot {
  const recentYears = sortRecentYears(response.years, 2)
  const latest = recentYears[recentYears.length - 1]
  const prior = recentYears.length >= 2 ? recentYears[recentYears.length - 2] : undefined

  if (!latest) {
    const unavailable: SecCompareMetricValue = {
      value: null,
      formattedValue: 'Unavailable',
    }
    return {
      ticker: response.ticker,
      cik: response.cik,
      companyName: response.companyName,
      fiscalYear: null,
      fiscalYearLabel: 'Unavailable',
      periodEnd: null,
      periodEndLabel: 'Unavailable',
      revenue: unavailable,
      operatingIncome: unavailable,
      netIncome: unavailable,
      yoyRevenueGrowth: unavailable,
      operatingMargin: unavailable,
      netProfitMargin: unavailable,
      operatingMarginPercent: null,
      netMarginPercent: null,
    }
  }

  const curRev = latest.revenue.value
  const priorRev = prior?.revenue.value ?? null
  const curOp = latest.operatingIncome.value
  const curNet = latest.netIncome.value

  const yoyRevenueGrowth =
    prior === undefined || curRev === null || priorRev === null
      ? { value: null, formattedValue: 'Unavailable' }
      : ratioMetric(curRev - priorRev, priorRev)

  const operatingMargin = ratioMetric(curOp, curRev)
  const netProfitMargin = ratioMetric(curNet, curRev)

  return {
    ticker: response.ticker,
    cik: response.cik,
    companyName: response.companyName,
    fiscalYear: latest.fiscalYear,
    fiscalYearLabel: `FY${latest.fiscalYear}`,
    periodEnd: latest.periodEnd,
    periodEndLabel: formatSecDate(latest.periodEnd),
    revenue: { value: curRev, formattedValue: formatSecUsd(curRev, unit) },
    operatingIncome: {
      value: curOp,
      formattedValue: formatSecUsd(curOp, unit),
    },
    netIncome: { value: curNet, formattedValue: formatSecUsd(curNet, unit) },
    yoyRevenueGrowth,
    operatingMargin,
    netProfitMargin,
    operatingMarginPercent: toChartPercentOrNull(operatingMargin.value),
    netMarginPercent: toChartPercentOrNull(netProfitMargin.value),
  }
}

export function buildSecCompareMarginChartData(
  snapshots: ReadonlyArray<SecCompareCompanySnapshot>,
): SecCompareMarginChartPoint[] {
  return snapshots.map((company) => ({
    ticker: company.ticker,
    companyName: company.companyName,
    periodEndLabel: company.periodEndLabel,
    operatingMarginPercent: company.operatingMarginPercent,
    netMarginPercent: company.netMarginPercent,
  }))
}

export function buildSecCompareRevenueChartData(
  snapshots: ReadonlyArray<SecCompareCompanySnapshot>,
  unit: SecDisplayUnit,
): SecCompareRevenueChartPoint[] {
  return snapshots.map((company) => ({
    ticker: company.ticker,
    companyName: company.companyName,
    fiscalYearLabel: `${company.ticker} · ${company.fiscalYearLabel}`,
    periodEndLabel: company.periodEndLabel,
    revenue: scaleUsdOrNull(company.revenue.value, unit),
  }))
}

export function buildSecCompareCsvFilename(
  tickers: ReadonlyArray<string>,
  unit: SecDisplayUnit = 'billions',
): string {
  const slug = formatCompareTickersParam(tickers) || 'sec'
  return sanitizeCsvFilename(`compare-${slug}-usd-${unit}.csv`)
}

function formatRatioForCsv(metric: SecCompareMetricValue): string {
  if (metric.value !== null) return metric.formattedValue
  return metric.formattedValue === 'Not meaningful' ? 'Not meaningful' : ''
}

export function compareSnapshotsToCsv(
  snapshots: ReadonlyArray<SecCompareCompanySnapshot>,
  unit: SecDisplayUnit,
): string {
  const headerRow: Array<string | number | null> = [
    `Metric (USD ${unit})`,
    ...snapshots.map((snap) => snap.ticker),
  ]

  const rows: Array<Array<string | number | null>> = [
    headerRow,
    ['Company', ...snapshots.map((snap) => snap.companyName)],
    [
      'Fiscal year',
      ...snapshots.map((snap) =>
        snap.fiscalYear === null ? '' : snap.fiscalYearLabel,
      ),
    ],
    ['Period end', ...snapshots.map((snap) => snap.periodEnd ?? '')],
    [
      'Revenue',
      ...snapshots.map(
        (snap) => scaleUsdOrNull(snap.revenue.value, unit) ?? '',
      ),
    ],
    [
      'Operating income',
      ...snapshots.map(
        (snap) => scaleUsdOrNull(snap.operatingIncome.value, unit) ?? '',
      ),
    ],
    [
      'Net income',
      ...snapshots.map(
        (snap) => scaleUsdOrNull(snap.netIncome.value, unit) ?? '',
      ),
    ],
    [
      'YoY revenue growth',
      ...snapshots.map((snap) => formatRatioForCsv(snap.yoyRevenueGrowth)),
    ],
    [
      'Operating margin',
      ...snapshots.map((snap) => formatRatioForCsv(snap.operatingMargin)),
    ],
    [
      'Net profit margin',
      ...snapshots.map((snap) => formatRatioForCsv(snap.netProfitMargin)),
    ],
  ]

  return rows
    .map((cells) => cells.map((cell) => escapeCsvCell(cell)).join(','))
    .join('\r\n')
}

import { formatFinancialAmount } from '../lib/financialFormatting'
import {
  calculateFinancialRatios,
  type AnnualFinancialRatios,
  type RatioResult,
} from '../lib/financialRatios'
import type { CompanyFinancialData } from '../types/financials'
import { sampleCompanies } from './sampleCompanies'

export type CompareMetricKind = 'percentage' | 'amount' | 'multiple'

export interface CompareCompanyColumn {
  ticker: string
  name: string
  sector: string
}

export interface CompareMetricCell {
  ticker: string
  rawValue: RatioResult
  isNumeric: boolean
  formattedValue: string
}

export interface CompareMetricRow {
  id:
    | 'revenueGrowth'
    | 'grossMargin'
    | 'operatingMargin'
    | 'netMargin'
    | 'freeCashFlowUsdMillions'
    | 'debtToEquity'
    | 'returnOnEquity'
    | 'returnOnInvestedCapital'
  label: string
  kind: CompareMetricKind
  cells: CompareMetricCell[]
}

export interface CompanyCompareTableData {
  fiscalYear: number
  fiscalYearLabel: string
  columns: CompareCompanyColumn[]
  rows: CompareMetricRow[]
}

export interface MarginComparisonChartPoint {
  ticker: string
  name: string
  operatingMarginPercent: number | null
  netMarginPercent: number | null
}

const METRIC_DEFINITIONS: ReadonlyArray<{
  id: CompareMetricRow['id']
  label: string
  kind: CompareMetricKind
  getValue: (ratios: AnnualFinancialRatios) => RatioResult
}> = [
  {
    id: 'revenueGrowth',
    label: 'Revenue growth',
    kind: 'percentage',
    getValue: (year) => year.revenueGrowth,
  },
  {
    id: 'grossMargin',
    label: 'Gross margin',
    kind: 'percentage',
    getValue: (year) => year.grossMargin,
  },
  {
    id: 'operatingMargin',
    label: 'Operating margin',
    kind: 'percentage',
    getValue: (year) => year.operatingMargin,
  },
  {
    id: 'netMargin',
    label: 'Net margin',
    kind: 'percentage',
    getValue: (year) => year.netMargin,
  },
  {
    id: 'freeCashFlowUsdMillions',
    label: 'Free cash flow (USD millions)',
    kind: 'amount',
    getValue: (year) => year.freeCashFlowUsdMillions,
  },
  {
    id: 'debtToEquity',
    label: 'Debt-to-equity',
    kind: 'multiple',
    getValue: (year) => year.debtToEquity,
  },
  {
    id: 'returnOnEquity',
    label: 'ROE',
    kind: 'percentage',
    getValue: (year) => year.returnOnEquity,
  },
  {
    id: 'returnOnInvestedCapital',
    label: 'ROIC',
    kind: 'percentage',
    getValue: (year) => year.returnOnInvestedCapital,
  },
]

export function formatCompareMetric(
  value: RatioResult,
  kind: CompareMetricKind,
): string {
  if (value === 'N/M') return 'Not meaningful'
  if (value === 'N/A' || !Number.isFinite(value)) return 'Unavailable'

  switch (kind) {
    case 'percentage': {
      const percent = value * 100
      const normalized = Math.abs(percent) < 0.05 ? 0 : percent
      return `${normalized.toFixed(1)}%`
    }
    case 'amount':
      return formatFinancialAmount(value === 0 ? 0 : value)
    case 'multiple': {
      const normalized = Math.abs(value) < 0.005 ? 0 : value
      return `${normalized.toFixed(2)}x`
    }
  }
}

export function getAvailableFiscalYears(
  companies: ReadonlyArray<CompanyFinancialData> = sampleCompanies,
): number[] {
  const years = new Set<number>()
  for (const company of companies) {
    for (const year of company.annualFinancials) {
      years.add(year.fiscalYear)
    }
  }
  return [...years].sort((left, right) => right - left)
}

function toChartPercentOrNull(value: RatioResult): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null
  }
  const rounded = Math.round(value * 1000) / 10
  return rounded === 0 ? 0 : rounded
}

export function buildCompanyCompareTable(
  fiscalYear: number,
  companies: ReadonlyArray<CompanyFinancialData> = sampleCompanies,
): CompanyCompareTableData {
  const ratiosByTicker = companies.map((company) => {
    const yearRatios = calculateFinancialRatios(company).find(
      (entry) => entry.fiscalYear === fiscalYear,
    )
    return { company, yearRatios }
  })

  return {
    fiscalYear,
    fiscalYearLabel: `FY ${fiscalYear}`,
    columns: companies.map((company) => ({
      ticker: company.ticker,
      name: company.name,
      sector: company.sector,
    })),
    rows: METRIC_DEFINITIONS.map((metric) => ({
      id: metric.id,
      label: metric.label,
      kind: metric.kind,
      cells: ratiosByTicker.map(({ company, yearRatios }) => {
        const rawValue: RatioResult = yearRatios
          ? metric.getValue(yearRatios)
          : 'N/A'
        return {
          ticker: company.ticker,
          rawValue,
          isNumeric: typeof rawValue === 'number' && Number.isFinite(rawValue),
          formattedValue: formatCompareMetric(rawValue, metric.kind),
        }
      }),
    })),
  }
}

export function buildMarginComparisonChartData(
  fiscalYear: number,
  companies: ReadonlyArray<CompanyFinancialData> = sampleCompanies,
): MarginComparisonChartPoint[] {
  return companies.map((company) => {
    const yearRatios = calculateFinancialRatios(company).find(
      (entry) => entry.fiscalYear === fiscalYear,
    )

    return {
      ticker: company.ticker,
      name: company.name,
      operatingMarginPercent: yearRatios
        ? toChartPercentOrNull(yearRatios.operatingMargin)
        : null,
      netMarginPercent: yearRatios
        ? toChartPercentOrNull(yearRatios.netMargin)
        : null,
    }
  })
}

import { describe, expect, it } from 'vitest'
import { calculateFinancialRatios } from '../lib/financialRatios'
import { sampleCompanies } from './sampleCompanies'
import {
  buildCompanyCompareTable,
  buildMarginComparisonChartData,
  formatCompareMetric,
  getAvailableFiscalYears,
} from './companyCompare'

describe('formatCompareMetric', () => {
  it('maps N/M to Not meaningful and N/A or non-finite to Unavailable', () => {
    expect(formatCompareMetric('N/M', 'percentage')).toBe('Not meaningful')
    expect(formatCompareMetric('N/M', 'multiple')).toBe('Not meaningful')
    expect(formatCompareMetric('N/A', 'percentage')).toBe('Unavailable')
    expect(formatCompareMetric(Number.NaN, 'amount')).toBe('Unavailable')
    expect(formatCompareMetric(Number.POSITIVE_INFINITY, 'percentage')).toBe(
      'Unavailable',
    )
  })

  it('formats percentages, USD millions amounts, and multiples cleanly', () => {
    expect(formatCompareMetric(0.2456, 'percentage')).toBe('24.6%')
    expect(formatCompareMetric(-0.052, 'percentage')).toBe('-5.2%')
    expect(formatCompareMetric(-0.0001, 'percentage')).toBe('0.0%')
    expect(formatCompareMetric(123.45, 'amount')).toBe('123.45')
    expect(formatCompareMetric(-12.34, 'amount')).toBe('(12.34)')
    expect(formatCompareMetric(0.856, 'multiple')).toBe('0.86x')
    expect(formatCompareMetric(-0.001, 'multiple')).toBe('0.00x')
  })
})

describe('getAvailableFiscalYears', () => {
  it('returns unique fiscal years sorted descending with latest year first', () => {
    expect(getAvailableFiscalYears(sampleCompanies)).toEqual([
      2025, 2024, 2023, 2022, 2021,
    ])
  })
})

describe('buildCompanyCompareTable', () => {
  it('builds all eight metrics for the three sample companies in FY 2025', () => {
    const table = buildCompanyCompareTable(2025, sampleCompanies)

    expect(table.fiscalYearLabel).toBe('FY 2025')
    expect(table.columns.map((col) => col.ticker)).toEqual(
      sampleCompanies.map((company) => company.ticker),
    )
    expect(table.rows.map((row) => row.id)).toEqual([
      'revenueGrowth',
      'grossMargin',
      'operatingMargin',
      'netMargin',
      'freeCashFlowUsdMillions',
      'debtToEquity',
      'returnOnEquity',
      'returnOnInvestedCapital',
    ])

    // Cross-check first company's operating margin against calculateFinancialRatios()
    const firstRatios = calculateFinancialRatios(sampleCompanies[0]).find(
      (year) => year.fiscalYear === 2025,
    )!
    const operatingRow = table.rows.find((row) => row.id === 'operatingMargin')!
    expect(operatingRow.cells[0].rawValue).toBe(firstRatios.operatingMargin)
    expect(operatingRow.cells[0].isNumeric).toBe(
      typeof firstRatios.operatingMargin === 'number',
    )
  })

  it('shows Unavailable for FY 2021 revenue growth and missing fiscal years', () => {
    const fy2021 = buildCompanyCompareTable(2021, sampleCompanies)
    const growthRow = fy2021.rows.find((row) => row.id === 'revenueGrowth')!
    expect(growthRow.cells.map((cell) => cell.formattedValue)).toEqual([
      'Unavailable',
      'Unavailable',
      'Unavailable',
    ])

    const missing = buildCompanyCompareTable(1999, sampleCompanies)
    const marginRow = missing.rows.find((row) => row.id === 'grossMargin')!
    expect(marginRow.cells.map((cell) => cell.formattedValue)).toEqual([
      'Unavailable',
      'Unavailable',
      'Unavailable',
    ])
  })

  it('renders N/M ratios as Not meaningful rather than 0% or $0', () => {
    const zeroRevenueCompany = structuredClone(sampleCompanies[0])
    const fy2025 = zeroRevenueCompany.annualFinancials.find(
      (year) => year.fiscalYear === 2025,
    )!
    fy2025.incomeStatement.revenue = 0

    const table = buildCompanyCompareTable(2025, [zeroRevenueCompany])
    const grossMargin = table.rows.find((row) => row.id === 'grossMargin')!
    const operatingMargin = table.rows.find(
      (row) => row.id === 'operatingMargin',
    )!
    const netMargin = table.rows.find((row) => row.id === 'netMargin')!

    expect(grossMargin.cells[0].formattedValue).toBe('Not meaningful')
    expect(grossMargin.cells[0].isNumeric).toBe(false)
    expect(operatingMargin.cells[0].formattedValue).toBe('Not meaningful')
    expect(netMargin.cells[0].formattedValue).toBe('Not meaningful')
  })
})

describe('buildMarginComparisonChartData', () => {
  it('converts operating and net margins to rounded percentages and skips N/M or N/A as null', () => {
    const zeroRevenueCompany = structuredClone(sampleCompanies[1])
    const fy2025 = zeroRevenueCompany.annualFinancials.find(
      (year) => year.fiscalYear === 2025,
    )!
    fy2025.incomeStatement.revenue = 0

    const chartData = buildMarginComparisonChartData(2025, [
      sampleCompanies[0],
      zeroRevenueCompany,
    ])

    const expected = calculateFinancialRatios(sampleCompanies[0]).find(
      (year) => year.fiscalYear === 2025,
    )!
    expect(chartData[0].ticker).toBe(sampleCompanies[0].ticker)
    expect(chartData[0].operatingMarginPercent).toBe(
      Math.round((expected.operatingMargin as number) * 1000) / 10,
    )
    expect(chartData[0].netMarginPercent).toBe(
      Math.round((expected.netMargin as number) * 1000) / 10,
    )

    // Zero revenue yields N/M -> null (never 0)
    expect(chartData[1].operatingMarginPercent).toBeNull()
    expect(chartData[1].netMarginPercent).toBeNull()

    // Missing fiscal year yields N/A -> null (never 0)
    const missingYear = buildMarginComparisonChartData(1999, [
      sampleCompanies[0],
    ])
    expect(missingYear[0].operatingMarginPercent).toBeNull()
    expect(missingYear[0].netMarginPercent).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import { secMultiCompanyStatementsSample } from '../lib/fixtures/sec-multi-company-statements-sample'
import {
  parseSecMultiCompanyBalanceSheet,
  parseSecMultiCompanyCashFlow,
} from '../lib/secMultiCompanyStatements'
import {
  buildSecMultiCompanyBalanceSheetChartData,
  buildSecMultiCompanyCashFlowChartData,
} from './secMultiCompanyCharts'

describe('multi-company SEC statement charts', () => {
  it('scales cash and short-term investments and total debt in both units', () => {
    const response = parseSecMultiCompanyBalanceSheet(
      secMultiCompanyStatementsSample.companyFacts.MSFT,
      'MSFT',
      '0000789019',
    )
    const latestYear = response.years.at(-1)
    if (!latestYear) throw new Error('MSFT annual balance sheet missing.')
    latestYear.cashAndCashEquivalents.value = 80_000_000_000
    latestYear.shortTermInvestments.value = 20_000_000_000
    latestYear.shortTermDebt.value = 10_000_000_000
    latestYear.longTermDebt.value = 50_000_000_000

    expect(buildSecMultiCompanyBalanceSheetChartData(response, 'billions').at(-1))
      .toMatchObject({
        fiscalYearLabel: 'FY2026',
        cashAndShortTermInvestments: 100,
        totalDebt: 60,
      })
    expect(buildSecMultiCompanyBalanceSheetChartData(response, 'millions').at(-1))
      .toMatchObject({
        cashAndShortTermInvestments: 100_000,
        totalDebt: 60_000,
      })
  })

  it('preserves null balance sheet components instead of treating them as zero', () => {
    const response = parseSecMultiCompanyBalanceSheet(
      secMultiCompanyStatementsSample.companyFacts.MSFT,
      'MSFT',
      '0000789019',
    )
    const latestYear = response.years.at(-1)
    if (!latestYear) throw new Error('MSFT annual balance sheet missing.')
    latestYear.cashAndCashEquivalents.value = 80_000_000_000
    latestYear.shortTermInvestments.value = null
    latestYear.shortTermDebt.value = 10_000_000_000
    latestYear.longTermDebt.value = null

    const point = buildSecMultiCompanyBalanceSheetChartData(
      response,
      'billions',
    ).at(-1)

    expect(point?.cashAndShortTermInvestments).toBeNull()
    expect(point?.totalDebt).toBeNull()
  })

  it('adds negative CapEx to operating cash flow to produce free cash flow', () => {
    const response = parseSecMultiCompanyCashFlow(
      secMultiCompanyStatementsSample.companyFacts.WMT,
      'WMT',
      '0000104169',
    )
    const latestYear = response.years.at(-1)
    if (!latestYear) throw new Error('WMT annual cash flow missing.')
    latestYear.operatingCashFlow.value = 100_000_000_000
    latestYear.capitalExpenditures.value = -25_000_000_000

    expect(buildSecMultiCompanyCashFlowChartData(response, 'billions').at(-1))
      .toMatchObject({
        fiscalYearLabel: 'FY2026',
        operatingCashFlow: 100,
        capex: -25,
        freeCashFlow: 75,
      })
    expect(buildSecMultiCompanyCashFlowChartData(response, 'millions').at(-1))
      .toMatchObject({
        operatingCashFlow: 100_000,
        capex: -25_000,
        freeCashFlow: 75_000,
      })
  })

  it('preserves null cash flow values rather than plotting zero', () => {
    const response = parseSecMultiCompanyCashFlow(
      secMultiCompanyStatementsSample.companyFacts.WMT,
      'WMT',
      '0000104169',
    )
    const latestYear = response.years.at(-1)
    if (!latestYear) throw new Error('WMT annual cash flow missing.')
    latestYear.operatingCashFlow.value = 100_000_000_000
    latestYear.capitalExpenditures.value = null

    const point = buildSecMultiCompanyCashFlowChartData(
      response,
      'billions',
    ).at(-1)

    expect(point?.operatingCashFlow).toBe(100)
    expect(point?.capex).toBeNull()
    expect(point?.freeCashFlow).toBeNull()
  })
})

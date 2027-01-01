import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { SecStatementTable } from '../components/SecStatementTable'
import { secMultiCompanyStatementsSample } from '../lib/fixtures/sec-multi-company-statements-sample'
import {
  parseSecMultiCompanyBalanceSheet,
  parseSecMultiCompanyCashFlow,
} from '../lib/secMultiCompanyStatements'
import {
  mapSecMultiCompanyBalanceSheet,
  mapSecMultiCompanyCashFlow,
} from './secMultiCompanyStatements'

describe('multi-company statement tables', () => {
  it('shows fiscal period ends, debt components, raw tags, and filing links', () => {
    const response = parseSecMultiCompanyBalanceSheet(
      secMultiCompanyStatementsSample.companyFacts.WMT,
      'WMT',
      '0000104169',
    )
    const mapped = mapSecMultiCompanyBalanceSheet(response)
    const latestYear = mapped.fiscalYears.find(
      (year) => year.fiscalYear === 2026,
    )
    const debtDetails = mapped.sections.find(
      (section) => section.id === 'debt-components',
    )
    const shortTermBorrowings = debtDetails?.rows.find((row) =>
      row.label.includes('Short-term borrowings (ShortTermBorrowings)'),
    )
    const markup = renderToStaticMarkup(
      createElement(SecStatementTable, {
        missingValueLabel: 'N/A',
        onUnitChange: () => {},
        statement: mapped,
        unit: 'millions',
      }),
    )

    expect(mapped.periodEndPrefix).toBe('As of')
    expect(latestYear).toMatchObject({
      fiscalYearLabel: 'FY2026',
      periodEnd: '2026-01-31',
      periodEndLabel: 'Jan 31, 2026',
    })
    expect(debtDetails?.title).toContain('do not add again')
    expect(shortTermBorrowings?.cells.some(
      (cell) =>
        cell.value === 9_000_000_000 &&
        cell.safeFilingUrl?.startsWith('https://www.sec.gov/'),
    )).toBe(true)
    expect(markup).toContain('As of Jan 31, 2026')
    expect(markup).toContain('(USD millions)')
    expect(markup).toContain('Short-term borrowings (ShortTermBorrowings)')
    expect(markup).toContain('Balance sheet snapshot')
    expect(markup).toContain('noncurrent marketable securities are not included')
  })

  it('renders missing values as N/A while preserving reported zero', () => {
    const response = parseSecMultiCompanyCashFlow(
      secMultiCompanyStatementsSample.companyFacts.WMT,
      'WMT',
      '0000104169',
    )
    const year2025 = response.years.find((year) => year.fiscalYear === 2025)
    if (!year2025) throw new Error('WMT FY2025 cash flow missing.')
    year2025.shareBasedCompensation = {
      value: null,
      unit: null,
      source: null,
    }

    const mapped = mapSecMultiCompanyCashFlow(response)
    const markup = renderToStaticMarkup(
      createElement(SecStatementTable, {
        missingValueLabel: 'N/A',
        onUnitChange: () => {},
        statement: mapped,
        unit: 'millions',
      }),
    )

    expect(mapped.periodEndPrefix).toBe('Ended')
    expect(markup).toContain('Ended Jan 31, 2026')
    expect(markup).toContain('(USD millions)')
    expect(markup).toContain('N/A')
    expect(markup).toContain('$0M')
    expect(markup).toContain('Cash flow snapshot')
    expect(markup).toContain('Free cash flow (USD millions)')
    expect(markup).not.toContain('Unavailable')
  })
})

describe('multi-company statement snapshots', () => {
  it('calculates current ratio, total debt, and net cash using available short-term assets', () => {
    const response = parseSecMultiCompanyBalanceSheet(
      secMultiCompanyStatementsSample.companyFacts.MSFT,
      'MSFT',
      '0000789019',
    )
    const latestYear = response.years.at(-1)
    if (!latestYear) throw new Error('MSFT annual balance sheet missing.')
    latestYear.totalCurrentAssets.value = 250_000_000_000
    latestYear.totalCurrentLiabilities.value = 100_000_000_000
    latestYear.shortTermDebt.value = 10_000_000_000
    latestYear.longTermDebt.value = 20_000_000_000
    latestYear.cashAndCashEquivalents.value = 25_000_000_000
    latestYear.shortTermInvestments.value = 15_000_000_000

    const mapped = mapSecMultiCompanyBalanceSheet(response, 'millions')
    const currentRatio = mapped.snapshot?.rows.find(
      (row) => row.id === 'currentRatio',
    )
    const totalDebt = mapped.snapshot?.rows.find(
      (row) => row.id === 'totalDebt',
    )
    const netCash = mapped.snapshot?.rows.find(
      (row) => row.id === 'netCashOrDebt',
    )

    expect(currentRatio?.cells.at(-1)).toMatchObject({
      value: 2.5,
      formattedValue: '2.50x',
    })
    expect(totalDebt?.cells.at(-1)).toMatchObject({
      value: 30_000_000_000,
      formattedValue: '$30,000M',
    })
    expect(netCash?.cells.at(-1)).toMatchObject({
      value: 10_000_000_000,
      formattedValue: '$10,000M',
    })
    expect(mapped.snapshot?.subtitle).toContain(
      'noncurrent marketable securities are not included',
    )
  })

  it('returns Unavailable for missing/non-finite inputs and Not meaningful for nonpositive liabilities', () => {
    const response = parseSecMultiCompanyBalanceSheet(
      secMultiCompanyStatementsSample.companyFacts.MSFT,
      'MSFT',
      '0000789019',
    )
    const latestYear = response.years.at(-1)
    const earlierYear = response.years.at(-2)
    if (!latestYear || !earlierYear) {
      throw new Error('MSFT annual balance sheet years missing.')
    }
    latestYear.totalCurrentAssets.value = null
    latestYear.shortTermDebt.value = Number.NaN
    earlierYear.totalCurrentLiabilities.value = 0

    const snapshot = mapSecMultiCompanyBalanceSheet(
      response,
      'billions',
    ).snapshot
    const currentRatio = snapshot?.rows.find(
      (row) => row.id === 'currentRatio',
    )
    const totalDebt = snapshot?.rows.find((row) => row.id === 'totalDebt')
    const netCash = snapshot?.rows.find((row) => row.id === 'netCashOrDebt')

    expect(currentRatio?.cells.at(-1)?.formattedValue).toBe('Unavailable')
    expect(currentRatio?.cells.at(-2)?.formattedValue).toBe('Not meaningful')
    expect(totalDebt?.cells.at(-1)?.formattedValue).toBe('Unavailable')
    expect(netCash?.cells.at(-1)?.formattedValue).toBe('Unavailable')
  })

  it('computes free cash flow by adding negative CapEx to operating cash flow', () => {
    const response = parseSecMultiCompanyCashFlow(
      secMultiCompanyStatementsSample.companyFacts.WMT,
      'WMT',
      '0000104169',
    )
    const latestYear = response.years.at(-1)
    if (!latestYear) throw new Error('WMT annual cash flow missing.')
    latestYear.operatingCashFlow.value = 100_000_000_000
    latestYear.capitalExpenditures.value = -25_000_000_000

    const snapshot = mapSecMultiCompanyCashFlow(response, 'billions').snapshot
    const freeCashFlow = snapshot?.rows.find(
      (row) => row.id === 'freeCashFlow',
    )

    expect(freeCashFlow?.cells.at(-1)).toMatchObject({
      value: 75_000_000_000,
      formattedValue: '$75.00B',
    })
  })

  it('returns Unavailable for free cash flow when either required input is missing or non-finite', () => {
    const response = parseSecMultiCompanyCashFlow(
      secMultiCompanyStatementsSample.companyFacts.WMT,
      'WMT',
      '0000104169',
    )
    const latestYear = response.years.at(-1)
    const earlierYear = response.years.at(-2)
    if (!latestYear || !earlierYear) {
      throw new Error('WMT annual cash flow years missing.')
    }
    latestYear.operatingCashFlow.value = null
    earlierYear.capitalExpenditures.value = Number.POSITIVE_INFINITY

    const freeCashFlow = mapSecMultiCompanyCashFlow(
      response,
      'millions',
    ).snapshot?.rows.find((row) => row.id === 'freeCashFlow')

    expect(freeCashFlow?.cells.at(-1)?.formattedValue).toBe('Unavailable')
    expect(freeCashFlow?.cells.at(-2)?.formattedValue).toBe('Unavailable')
  })
})

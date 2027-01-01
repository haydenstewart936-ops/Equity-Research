import { describe, expect, it } from 'vitest'
import { secMultiCompanyStatementsSample } from './fixtures/sec-multi-company-statements-sample'
import { buildSecTickerDcfDefaults } from './secTickerDcf'
import { parseSecMultiCompanyValuationInputs } from './secMultiCompanyStatements'

const microsoftInputs = parseSecMultiCompanyValuationInputs(
  secMultiCompanyStatementsSample.companyFacts.MSFT,
  'MSFT',
  '0000789019',
)

describe('dynamic SEC DCF input adapter', () => {
  it('builds filing-sourced baselines without carrying Apple or zero defaults', () => {
    const defaults = buildSecTickerDcfDefaults(microsoftInputs)

    expect(defaults.fields).toMatchObject({
      currentSharePriceUsd: '',
      baseRevenueUsdMillions: '300000',
      operatingMargin: '43.33',
      taxRate: '12.00',
      daPercentOfRevenue: '7.67',
      capexPercentOfRevenue: '10.00',
      totalDebtUsdMillions: '67000',
      cashAndSecuritiesUsdMillions: '140000',
      dilutedSharesMillions: '7400',
      revenueGrowth: '',
      workingCapitalPercentOfRevenue: '',
      riskFreeRate: '',
      beta: '',
      equityRiskPremium: '',
      costOfDebt: '',
      terminalGrowth: '',
    })
    expect(defaults.sources.baseRevenueUsdMillions[0]).toMatchObject({
      tag: 'RevenueFromContractWithCustomerExcludingAssessedTax',
      form: '10-K',
      periodEnd: '2026-06-30',
    })
    expect(defaults.sources.taxRate.map((source) => source.tag)).toEqual([
      'IncomeTaxExpenseBenefit',
      'IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest',
    ])
    expect(defaults.sources.cashAndSecuritiesUsdMillions.map((source) => source.tag))
      .toEqual([
        'CashAndCashEquivalentsAtCarryingValue',
        'ShortTermInvestments',
        'MarketableSecuritiesNoncurrent',
      ])
    expect(defaults.sources.dilutedSharesMillions[0]?.tag).toBe(
      'WeightedAverageNumberOfDilutedSharesOutstanding',
    )
    expect(defaults.missingItems).toEqual([])
  })

  it('rounds baseline percentages and fractional USD-million/share values for display', () => {
    const inputs = structuredClone(microsoftInputs)
    inputs.revenue.value = 300_000_125_000
    inputs.operatingIncome.value = 57_840_024_100
    inputs.incomeTaxExpense.value = 31_350_000_000
    inputs.depreciationAndAmortization.value = 16_440_006_850
    inputs.capitalExpenditures.value = -25_500_010_625
    inputs.shortTermDebt.value = 12_345_678_900
    inputs.longTermDebt.value = 54_321_098_700
    inputs.dilutedShares.value = 7_400_123_456

    const defaults = buildSecTickerDcfDefaults(inputs)

    expect(defaults.fields).toMatchObject({
      baseRevenueUsdMillions: '300000.13',
      operatingMargin: '19.28',
      taxRate: '25.08',
      daPercentOfRevenue: '5.48',
      capexPercentOfRevenue: '8.50',
      totalDebtUsdMillions: '66666.78',
      dilutedSharesMillions: '7400.12',
    })
    expect(inputs.revenue.value).toBe(300_000_125_000)
  })

  it('keeps incomplete cash, debt, and diluted-share inputs blank rather than using zero or DEI shares', () => {
    const defaults = buildSecTickerDcfDefaults(
      parseSecMultiCompanyValuationInputs(
        secMultiCompanyStatementsSample.companyFacts.WMT,
        'WMT',
        '0000104169',
      ),
    )

    expect(defaults.fields.cashAndSecuritiesUsdMillions).toBe('')
    expect(defaults.fields.dilutedSharesMillions).toBe('')
    expect(defaults.sources.dilutedSharesMillions).toEqual([])
    expect(defaults.missingItems).toContain('Cash and all marketable securities')
    expect(defaults.missingItems).toContain('Weighted-average diluted shares')
  })

  it('leaves tax rate blank for a tax benefit or nonpositive pretax income', () => {
    const taxBenefit = structuredClone(microsoftInputs)
    taxBenefit.incomeTaxExpense.value = -1_000_000_000
    const lossBeforeTaxes = structuredClone(microsoftInputs)
    lossBeforeTaxes.incomeBeforeTaxes.value = 0

    expect(buildSecTickerDcfDefaults(taxBenefit).fields.taxRate).toBe('')
    expect(buildSecTickerDcfDefaults(lossBeforeTaxes).fields.taxRate).toBe('')
  })
})

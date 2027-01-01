import { describe, expect, it } from 'vitest'
import { sampleCompany } from '../data/sampleCompany'
import { sampleCompanies } from '../data/sampleCompanies'
import {
  calculateDcf,
  DEFAULT_DCF_ASSUMPTION_FIELDS,
  getDcfDefaultAssumptionFields,
  parseDcfAssumptionFields,
} from './dcf'
import type { DcfAssumptionFields, DcfAssumptions } from '../types/dcf'

const handCheckedAssumptions: DcfAssumptions = {
  revenueGrowth: 0,
  operatingMargin: 0.2,
  taxRate: 0.25,
  depreciationAndAmortizationPercentOfRevenue: 0.1,
  capitalExpendituresPercentOfRevenue: 0.05,
  workingCapitalInvestmentPercentOfRevenue: 0,
  riskFreeRate: 0.04,
  beta: 1,
  equityRiskPremium: 0.06,
  costOfDebt: 0.05,
  marketValueOfDebtUsdMillions: 0,
  terminalGrowth: 0.02,
}

describe('DCF assumptions and valuation', () => {
  it('uses the illustrative 3% terminal growth default', () => {
    expect(DEFAULT_DCF_ASSUMPTION_FIELDS.terminalGrowth).toBe('3') // The editable form default is 3%.
    const parsed = parseDcfAssumptionFields(DEFAULT_DCF_ASSUMPTION_FIELDS)
    expect(parsed.valid).toBe(true)
    if (!parsed.valid) return

    const result = calculateDcf(sampleCompany, parsed.assumptions)
    expect(result.valid).toBe(true)
    if (!result.valid) return
    expect(result.output.terminalGrowth).toBe(0.03) // 3 entered percentage points / 100 = 0.03.
  })

  it('provides distinct illustrative assumptions for each sample company', () => {
    const bmdv = getDcfDefaultAssumptionFields('BMDV')
    const cvfd = getDcfDefaultAssumptionFields('CVFD')
    const khrb = getDcfDefaultAssumptionFields('KHRB')

    expect(bmdv).toEqual(DEFAULT_DCF_ASSUMPTION_FIELDS) // Blue Mesa keeps its own illustrative defaults.
    expect(new Set([JSON.stringify(bmdv), JSON.stringify(cvfd), JSON.stringify(khrb)]).size).toBe(3) // Each ticker maps to a different assumption set.
    expect(cvfd.marketValueOfDebtUsdMillions).toBe('35') // CVFD FY 2025 debt is 10 short-term + 25 long-term = 35.
    expect(khrb.marketValueOfDebtUsdMillions).toBe('195') // KHRB FY 2025 debt is 85 short-term + 110 long-term = 195.

    for (const company of sampleCompanies) {
      const parsed = parseDcfAssumptionFields(getDcfDefaultAssumptionFields(company.ticker))
      expect(parsed.valid).toBe(true)
      if (!parsed.valid) continue
      expect(calculateDcf(company, parsed.assumptions).valid).toBe(true) // Each company starts with a valid illustrative DCF.
    }
  })

  it('shows hand-checked year-end cash flow math and valuation outputs', () => {
    const result = calculateDcf(sampleCompany, handCheckedAssumptions)
    expect(result.valid).toBe(true)
    if (!result.valid) return

    const output = result.output
    expect(output.costOfEquity).toBeCloseTo(0.1, 8) // 4% risk-free + 1 beta × 6% premium = 10%.
    expect(output.afterTaxCostOfDebt).toBeCloseTo(0.0375, 8) // 5% debt cost × (1 - 25% tax) = 3.75%.
    expect(output.marketValueOfEquityUsdMillions).toBe(602) // $28/share × 21.5 million shares = $602 million.
    expect(output.marketValueOfDebtUsdMillions).toBe(0) // The test's WACC debt market value assumption is $0 million.
    expect(output.equityWeight).toBe(1) // $602 million equity / ($602 million equity + $0 million debt) = 100%.
    expect(output.debtWeight).toBe(0) // $0 million debt / $602 million total market capital = 0%.
    expect(output.wacc).toBeCloseTo(0.1, 8) // 10% cost of equity × 100% weight + 3.75% debt cost × 0% weight = 10%.

    expect(output.forecastYears).toHaveLength(5) // FY 2026, 2027, 2028, 2029, and 2030.
    const firstYear = output.forecastYears[0]
    expect(firstYear.fiscalYear).toBe(2026) // FY 2025 base year + first forecast period = FY 2026.
    expect(firstYear.revenueUsdMillions).toBe(310) // 310 FY 2025 revenue × (1 + 0% growth) = 310.
    expect(firstYear.operatingIncomeUsdMillions).toBe(62) // 310 revenue × 20% operating margin = 62.
    expect(firstYear.operatingTaxesUsdMillions).toBe(15.5) // 62 operating income × 25% tax rate = 15.5.
    expect(firstYear.nopatUsdMillions).toBe(46.5) // 62 operating income × (1 - 25% tax) = 46.5.
    expect(firstYear.depreciationAndAmortizationUsdMillions).toBe(31) // 310 revenue × 10% D&A = 31.
    expect(firstYear.workingCapitalInvestmentUsdMillions).toBe(0) // 310 revenue × 0% working capital investment = 0.
    expect(firstYear.workingCapitalCashEffectUsdMillions).toBeCloseTo(0, 8) // -0 working capital investment = $0 cash effect.
    expect(firstYear.capitalExpendituresUsdMillions).toBe(15.5) // 310 revenue × 5% capex = 15.5.
    expect(firstYear.unleveredFreeCashFlowUsdMillions).toBe(62) // 46.5 NOPAT + 31 D&A + 0 working-capital cash effect - 15.5 capex = 62.
    expect(firstYear.discountFactor).toBeCloseTo(1 / 1.1, 8) // FY 2026 is received at year-end, so t=1 and factor=1/(1+10%)^1.
    expect(firstYear.presentValueUsdMillions).toBeCloseTo(62 / 1.1, 8) // 62 FY 2026 UFCF / (1 + 10%) = 56.363636 million.

    const finalYear = output.forecastYears[4]
    expect(finalYear.period).toBe(5) // FY 2030 year-end is five years after the FY 2025 valuation date.
    expect(finalYear.discountFactor).toBeCloseTo(1 / 1.1 ** 5, 8) // Year-end discount factor is 1/(1+10%)^5.
    expect(finalYear.presentValueUsdMillions).toBeCloseTo(62 / 1.1 ** 5, 8) // 62 FY 2030 UFCF / (1+10%)^5 ≈ 38.497122 million.
    expect(output.terminalValueUsdMillions).toBeCloseTo(790.5, 8) // 62 × (1+2%) / (10%-2%) = 790.5 million.
    expect(output.presentValueOfTerminalValueUsdMillions).toBeCloseTo(490.838306, 5) // 790.5 / (1+10%)^5 ≈ 490.838306 million.
    expect(output.enterpriseValueUsdMillions).toBeCloseTo(725.867086, 5) // Sum of five discounted $62 million UFCFs + $490.838306 million PV terminal value.
    expect(output.terminalValuePercentOfEnterpriseValue).toBeCloseTo(0.67621, 4) // $490.838306 million PV terminal / $725.867086 million EV ≈ 67.621%.

    expect(output.balanceSheetDebtUsdMillions).toBe(98) // FY 2025 balance-sheet debt is $18 million short-term + $80 million long-term.
    expect(output.cashUsdMillions).toBe(126) // FY 2025 balance-sheet cash is $126 million.
    expect(output.equityValueUsdMillions).toBeCloseTo(753.867086, 5) // $725.867086 million EV - $98 million book debt + $126 million cash.
    expect(output.impliedSharePriceUsdPerShare).toBeCloseTo(35.063585, 5) // $753.867086 million equity / 21.5 million diluted shares ≈ $35.063585/share.
    expect(output.upsideDownsidePercent).toBeCloseTo(0.25227, 4) // $35.063585 implied / $28 sample price - 1 ≈ 25.227% upside.
  })

  it('uses market value debt for WACC weights and balance-sheet debt for the equity bridge', () => {
    const assumptions = { ...handCheckedAssumptions, marketValueOfDebtUsdMillions: 602 }
    const result = calculateDcf(sampleCompany, assumptions)
    expect(result.valid).toBe(true)
    if (!result.valid) return

    expect(result.output.marketValueOfDebtUsdMillions).toBe(602) // Explicit illustrative market value debt assumption.
    expect(result.output.balanceSheetDebtUsdMillions).toBe(98) // Bridge debt remains FY 2025 book debt: 18 + 80.
    expect(result.output.equityWeight).toBe(0.5) // $602 million market equity / ($602 million equity + $602 million debt) = 50%.
    expect(result.output.debtWeight).toBe(0.5) // $602 million market debt / $1,204 million total capital = 50%.
    expect(result.output.wacc).toBeCloseTo(0.06875, 8) // 10% × 50% + 3.75% × 50% = 6.875%.
  })

  it('builds a 5 by 5 WACC and terminal growth sensitivity table', () => {
    const result = calculateDcf(sampleCompany, handCheckedAssumptions)
    expect(result.valid).toBe(true)
    if (!result.valid) return

    const sensitivity = result.output.sensitivity
    expect(sensitivity.rows).toHaveLength(5) // Five WACC scenarios: -1%, -0.5%, base, +0.5%, +1%.
    expect(sensitivity.terminalGrowthRates).toHaveLength(5) // Five terminal growth scenarios at the same offsets.
    expect(sensitivity.rows[0].wacc).toBeCloseTo(0.09, 8) // 10% base WACC - 1 percentage point = 9%.
    expect(sensitivity.rows[4].wacc).toBeCloseTo(0.11, 8) // 10% base WACC + 1 percentage point = 11%.
    expect(sensitivity.terminalGrowthRates[0]).toBeCloseTo(0.01, 8) // 2% base terminal growth - 1 percentage point = 1%.
    expect(sensitivity.terminalGrowthRates[4]).toBeCloseTo(0.03, 8) // 2% base terminal growth + 1 percentage point = 3%.
    expect(sensitivity.rows.every((row) => row.impliedSharePrices.length === 5)).toBe(true) // Five terminal growth values in every WACC row.
    expect(sensitivity.rows[2].impliedSharePrices[2]).toBeCloseTo(35.063585, 5) // Base WACC/base growth cell equals the hand-checked base DCF value.
  })

  it('marks sensitivity cells N/M when terminal growth is not below WACC', () => {
    const result = calculateDcf(sampleCompany, {
      ...handCheckedAssumptions,
      terminalGrowth: 0.09,
    })
    expect(result.valid).toBe(true)
    if (!result.valid) return

    expect(result.output.sensitivity.rows[0].impliedSharePrices[3]).toBe('N/M') // 9.5% terminal growth >= 9% WACC.
    expect(result.output.sensitivity.rows[0].impliedSharePrices[4]).toBe('N/M') // 10% terminal growth >= 9% WACC.
  })

  it('rejects terminal growth greater than or equal to base WACC', () => {
    const result = calculateDcf(sampleCompany, {
      ...handCheckedAssumptions,
      terminalGrowth: 0.1,
    })
    expect(result.valid).toBe(false) // 10% terminal growth is not less than the 10% base WACC.
    if (!result.valid) {
      expect(result.errors).toContain('Terminal growth must be less than WACC.')
    }
  })

  it('reports blank and invalid form inputs instead of converting them to zero', () => {
    const blankFields: DcfAssumptionFields = {
      ...DEFAULT_DCF_ASSUMPTION_FIELDS,
      revenueGrowth: '',
    }
    const blankResult = parseDcfAssumptionFields(blankFields)
    expect(blankResult.valid).toBe(false) // Empty string is rejected before numeric conversion.
    if (!blankResult.valid) expect(blankResult.fieldErrors.revenueGrowth).toBe('Enter a value.')

    const invalidFields: DcfAssumptionFields = {
      ...DEFAULT_DCF_ASSUMPTION_FIELDS,
      beta: 'not a number',
    }
    const invalidResult = parseDcfAssumptionFields(invalidFields)
    expect(invalidResult.valid).toBe(false) // Non-numeric text is rejected, not treated as zero.
    if (!invalidResult.valid) expect(invalidResult.fieldErrors.beta).toBe('Enter a valid number.')
  })
})

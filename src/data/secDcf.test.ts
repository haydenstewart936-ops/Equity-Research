import { describe, expect, it } from 'vitest'
import {
  buildDefaultSecDcfFields,
  calculateSecDcf,
  parseSecDcfFields,
  type SecDcfAssumptions,
} from './secDcf'
import type {
  SecAaplBalanceSheetResponse,
  SecAaplCashFlowStatementResponse,
  SecAaplIncomeStatementResponse,
} from '../types/sec'

function makeBaseAssumptions(
  overrides: Partial<SecDcfAssumptions> = {},
): SecDcfAssumptions {
  return {
    baseFiscalYear: 2026,
    baseRevenueUsdMillions: 1000,
    revenueGrowth: 0.1,
    operatingMargin: 0.2,
    taxRate: 0.25,
    daPercentOfRevenue: 0.05,
    capexPercentOfRevenue: 0.05,
    workingCapitalPercentOfRevenue: 0,
    riskFreeRate: 0.04,
    beta: 1.0,
    equityRiskPremium: 0.06,
    costOfDebt: 0.05,
    terminalGrowth: 0.02,
    totalDebtUsdMillions: 200,
    cashAndSecuritiesUsdMillions: 100,
    currentSharePriceUsd: 10,
    dilutedSharesMillions: 180,
    ...overrides,
  }
}

describe('calculateSecDcf', () => {
  it('computes hand-checked WACC, 5-year UFCF, terminal value, EV bridge, and implied price', () => {
    // Hand-checked math:
    // Cost of equity = 0.04 + 1.0 * 0.06 = 0.10 (10%)
    // After-tax cost of debt = 0.05 * (1 - 0.25) = 0.0375 (3.75%)
    // Equity MV = 10 * 180 = 1800; Debt = 200; Total capital = 2000
    // Weights: Equity = 0.9, Debt = 0.1
    // WACC = 0.9 * 0.10 + 0.1 * 0.0375 = 0.09375 (9.375%)
    // UFCF margin = 0.20 * (1 - 0.25) + 0.05 - 0 - 0.05 = 0.15 (15% of revenue)
    // Year 1 rev = 1100, UFCF = 165
    // Year 5 rev = 1000 * 1.1^5 = 1610.51, UFCF = 241.5765
    // TV = 241.5765 * 1.02 / (0.09375 - 0.02) = 3341.12576...
    const result = calculateSecDcf(makeBaseAssumptions())
    expect(result.valid).toBe(true)
    if (!result.valid) return

    const { output } = result
    expect(output.costOfEquity).toBeCloseTo(0.1, 6)
    expect(output.afterTaxCostOfDebt).toBeCloseTo(0.0375, 6)
    expect(output.equityWeight).toBeCloseTo(0.9, 6)
    expect(output.debtWeight).toBeCloseTo(0.1, 6)
    expect(output.wacc).toBeCloseTo(0.09375, 6)

    expect(output.forecastYears).toHaveLength(5)
    expect(output.forecastYears[0].fiscalYearLabel).toBe('FY2027')
    expect(output.forecastYears[0].revenueUsdMillions).toBeCloseTo(1100, 4)
    expect(output.forecastYears[0].unleveredFreeCashFlowUsdMillions).toBeCloseTo(
      165,
      4,
    )
    expect(output.forecastYears[4].revenueUsdMillions).toBeCloseTo(1610.51, 4)
    expect(output.forecastYears[4].unleveredFreeCashFlowUsdMillions).toBeCloseTo(
      241.5765,
      4,
    )

    const expectedTv = (241.5765 * 1.02) / (0.09375 - 0.02)
    expect(output.terminalValueUsdMillions).toBeCloseTo(expectedTv, 3)

    const expectedPvTv = expectedTv / Math.pow(1.09375, 5)
    expect(output.presentValueOfTerminalValueUsdMillions).toBeCloseTo(
      expectedPvTv,
      3,
    )

    const expectedEv =
      output.forecastYears.reduce(
        (sum, year) => sum + year.presentValueUsdMillions,
        0,
      ) + expectedPvTv
    expect(output.enterpriseValueUsdMillions).toBeCloseTo(expectedEv, 4)
    expect(output.equityValueUsdMillions).toBeCloseTo(
      expectedEv - 200 + 100,
      4,
    )
    expect(output.impliedSharePriceUsd).toBeCloseTo(
      (expectedEv - 100) / 180,
      4,
    )
    expect(output.upsideDownsidePercent).toBeCloseTo(
      output.impliedSharePriceUsd / 10 - 1,
      6,
    )
    // Center sensitivity cell (2,2) matches base implied share price
    expect(output.sensitivity.rows[2].impliedSharePrices[2]).toBeCloseTo(
      output.impliedSharePriceUsd,
      4,
    )
  })

  it('rejects terminal growth >= WACC and marks sensitivity cells Not meaningful', () => {
    const invalid = calculateSecDcf(
      makeBaseAssumptions({ terminalGrowth: 0.1 }),
    )
    expect(invalid.valid).toBe(false)
    if (!invalid.valid) {
      expect(invalid.errors[0]).toMatch(/Terminal growth/i)
    }

    // With WACC ~ 5% and terminalGrowth = 4.5%, bottom-left / upper-right cells have g >= WACC
    const tight = calculateSecDcf(
      makeBaseAssumptions({
        riskFreeRate: 0.02,
        beta: 0.5,
        equityRiskPremium: 0.06,
        costOfDebt: 0.04,
        terminalGrowth: 0.045,
      }),
    )
    expect(tight.valid).toBe(true)
    if (!tight.valid) return

    // Row 0 has WACC - 1% (~3.85%), Col 4 has g + 1% (5.5%) -> g >= WACC
    expect(tight.output.sensitivity.rows[0].impliedSharePrices[4]).toBe(
      'Not meaningful',
    )
  })
})

describe('buildDefaultSecDcfFields and parseSecDcfFields', () => {
  it('pre-fills editable baselines from Apple FY2026 audited statements and validates bad inputs', () => {
    const wrap = (val: number | null) => ({
      value: val,
      unit: val === null ? null : ('USD' as const),
      source: null,
    })

    const income = {
      ticker: 'AAPL',
      cik: '0000320193',
      companyName: 'Apple Inc.',
      years: [
        {
          fiscalYear: 2026,
          periodEnd: '2026-09-26',
          revenue: wrap(478_834_000_000),
          operatingIncome: wrap(158_063_000_000),
          netIncome: wrap(132_175_000_000),
          weightedAverageDilutedShares: {
            value: 14_720_306_000,
            unit: 'shares',
            source: {
              tag: 'WeightedAverageNumberOfDilutedSharesOutstanding',
              form: '10-K',
              accessionNumber: '0000320193-26-000026',
              filed: '2026-11-03',
              filingUrl:
                'https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/0000320193-26-000026-index.html',
              period: { start: '2025-09-28', end: '2026-09-26' },
            },
          },
        },
      ],
    } as SecAaplIncomeStatementResponse

    const balance = {
      ticker: 'AAPL',
      cik: '0000320193',
      companyName: 'Apple Inc.',
      years: [
        {
          fiscalYear: 2026,
          periodEnd: '2026-09-26',
          commercialPaper: wrap(1_997_000_000),
          currentTermDebt: wrap(9_906_000_000),
          noncurrentTermDebt: wrap(68_208_000_000),
          cashAndCashEquivalents: wrap(36_305_000_000),
          currentMarketableSecurities: wrap(20_417_000_000),
          noncurrentMarketableSecurities: wrap(80_213_000_000),
        },
      ],
    } as unknown as SecAaplBalanceSheetResponse

    const cashFlow = {
      ticker: 'AAPL',
      cik: '0000320193',
      companyName: 'Apple Inc.',
      years: [
        {
          fiscalYear: 2026,
          periodEnd: '2026-09-26',
          depreciationAndAmortization: wrap(13_423_000_000),
          propertyPlantAndEquipmentPurchases: wrap(-9_041_000_000),
        },
      ],
    } as unknown as SecAaplCashFlowStatementResponse

    const { fields, meta } = buildDefaultSecDcfFields(
      income,
      balance,
      cashFlow,
    )

    expect(meta.fiscalYear).toBe(2026)
    expect(meta.missingItems).toEqual([])
    expect(fields.baseRevenueUsdMillions).toBe('478834')
    expect(fields.operatingMargin).toBe('33.0')
    expect(fields.daPercentOfRevenue).toBe('2.8')
    expect(fields.capexPercentOfRevenue).toBe('1.9')
    expect(fields.totalDebtUsdMillions).toBe('80111')
    expect(fields.cashAndSecuritiesUsdMillions).toBe('136935')
    expect(fields.dilutedSharesMillions).toBe('14720.306')
    expect(meta.dilutedSharesSource).toMatchObject({
      tag: 'WeightedAverageNumberOfDilutedSharesOutstanding',
      form: '10-K',
      filed: '2026-11-03',
      period: { start: '2025-09-28', end: '2026-09-26' },
    })

    const parsed = parseSecDcfFields(fields, meta.fiscalYear)
    expect(parsed.valid).toBe(true)

    const invalid = parseSecDcfFields(
      {
        ...fields,
        currentSharePriceUsd: '-10',
        dilutedSharesMillions: '0',
        taxRate: '150',
      },
      meta.fiscalYear,
    )
    expect(invalid.valid).toBe(false)
    if (!invalid.valid) {
      expect(invalid.fieldErrors.currentSharePriceUsd).toBeTruthy()
      expect(invalid.fieldErrors.dilutedSharesMillions).toBeTruthy()
      expect(invalid.fieldErrors.taxRate).toBeTruthy()
    }

    const missingSharesIncome = {
      ...income,
      years: income.years.map((year) => ({
        ...year,
        weightedAverageDilutedShares: {
          value: null,
          unit: null,
          source: null,
        },
      })),
    }
    const missingShares = buildDefaultSecDcfFields(
      missingSharesIncome,
      balance,
      cashFlow,
    )
    expect(missingShares.fields.dilutedSharesMillions).toBe('')
    expect(missingShares.meta.dilutedSharesSource).toBeNull()
    expect(missingShares.meta.missingItems).toContain(
      'Weighted-average diluted shares',
    )
  })
})

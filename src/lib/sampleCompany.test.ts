import { describe, expect, it } from 'vitest'
import { sampleCompanies } from '../data/sampleCompanies'
import {
  USD_MILLIONS,
  type BalanceSheet,
} from '../types/financials'

function expectBalanceSheetSubtotals(balanceSheet: BalanceSheet) {
  expect(balanceSheet.totalCurrentAssets).toBe(
    balanceSheet.cashAndCashEquivalents +
      balanceSheet.accountsReceivable +
      balanceSheet.inventory +
      balanceSheet.otherCurrentAssets,
  )
  expect(balanceSheet.totalAssets).toBe(
    balanceSheet.totalCurrentAssets +
      balanceSheet.propertyPlantAndEquipment +
      balanceSheet.otherNonCurrentAssets,
  )
  expect(balanceSheet.totalCurrentLiabilities).toBe(
    balanceSheet.accountsPayable +
      balanceSheet.accruedLiabilities +
      balanceSheet.shortTermDebt,
  )
  expect(balanceSheet.totalLiabilities).toBe(
    balanceSheet.totalCurrentLiabilities + balanceSheet.longTermDebt,
  )
  expect(balanceSheet.totalShareholdersEquity).toBe(
    balanceSheet.commonStock + balanceSheet.retainedEarnings,
  )
  expect(balanceSheet.totalLiabilitiesAndEquity).toBe(
    balanceSheet.totalLiabilities + balanceSheet.totalShareholdersEquity,
  )
}

for (const sampleCompany of sampleCompanies) {
  describe(`${sampleCompany.name} (${sampleCompany.ticker}) sample data`, () => {
  it('is clearly labeled and covers FY 2021 through FY 2025', () => {
    expect(sampleCompany.sampleDataLabel).toBe('Fictional sample data only')
    expect(sampleCompany.signConvention).toContain('negative')
    expect(sampleCompany.openingBalanceSheet.fiscalYearLabel).toBe(
      'FY 2020 opening balance',
    )
    expect(sampleCompany.annualFinancials.map((year) => year.fiscalYear)).toEqual(
      [2021, 2022, 2023, 2024, 2025],
    )

    for (const year of sampleCompany.annualFinancials) {
      expect(year.fiscalYearLabel).toBe(`FY ${year.fiscalYear}`)
      expect(year.incomeStatement.unit).toBe(USD_MILLIONS)
      expect(year.balanceSheet.unit).toBe(USD_MILLIONS)
      expect(year.cashFlowStatement.unit).toBe(USD_MILLIONS)
      expect(year.sampleSharePriceUSDPerShare).toBeGreaterThan(0)
      expect(year.dilutedSharesOutstandingMillions).toBeGreaterThan(0)
    }
  })

  it('has a balanced and internally totaled opening balance sheet', () => {
    const opening = sampleCompany.openingBalanceSheet.balanceSheet

    expectBalanceSheetSubtotals(opening)
    expect(opening.totalAssets).toBe(
      opening.totalLiabilities + opening.totalShareholdersEquity,
    )
  })

  for (const [index, year] of sampleCompany.annualFinancials.entries()) {
    const previousBalanceSheet =
      index === 0
        ? sampleCompany.openingBalanceSheet.balanceSheet
        : sampleCompany.annualFinancials[index - 1].balanceSheet

    describe(year.fiscalYearLabel, () => {
      it('balances assets with liabilities and shareholders’ equity', () => {
        expect(year.balanceSheet.totalAssets).toBe(
          year.balanceSheet.totalLiabilities +
            year.balanceSheet.totalShareholdersEquity,
        )
      })

      it('stores subtotals as values that match their line items', () => {
        const income = year.incomeStatement
        const balance = year.balanceSheet
        const cashFlow = year.cashFlowStatement

        expect(income.grossProfit).toBe(
          income.revenue + income.costOfRevenue,
        )
        expect(income.operatingIncome).toBe(
          income.grossProfit +
            income.researchAndDevelopmentExpense +
            income.sellingGeneralAndAdministrativeExpense +
            income.depreciationAndAmortizationExpense,
        )
        expect(income.incomeBeforeTaxes).toBe(
          income.operatingIncome + income.interestExpense,
        )
        expect(income.netIncome).toBe(
          income.incomeBeforeTaxes + income.incomeTaxExpense,
        )
        expectBalanceSheetSubtotals(balance)

        expect(cashFlow.netChangeInWorkingCapital).toBe(
          cashFlow.changeInAccountsReceivable +
            cashFlow.changeInInventory +
            cashFlow.changeInOtherCurrentAssets +
            cashFlow.changeInAccountsPayable +
            cashFlow.changeInAccruedLiabilities,
        )
        expect(cashFlow.netCashFromOperatingActivities).toBe(
          cashFlow.netIncome +
            cashFlow.depreciationAndAmortizationAddBack +
            cashFlow.changeInAccountsReceivable +
            cashFlow.changeInInventory +
            cashFlow.changeInOtherCurrentAssets +
            cashFlow.changeInAccountsPayable +
            cashFlow.changeInAccruedLiabilities,
        )
        expect(cashFlow.netCashFromInvestingActivities).toBe(
          cashFlow.capitalExpenditures,
        )
        expect(cashFlow.netCashFromFinancingActivities).toBe(
          cashFlow.shortTermDebtIssued +
            cashFlow.shortTermDebtRepaid +
            cashFlow.longTermDebtIssued +
            cashFlow.longTermDebtRepaid +
            cashFlow.dividendsPaid,
        )
        expect(cashFlow.netChangeInCash).toBe(
          cashFlow.netCashFromOperatingActivities +
            cashFlow.netCashFromInvestingActivities +
            cashFlow.netCashFromFinancingActivities,
        )
      })

      it('ties cash and net income across the three statements', () => {
        expect(year.cashFlowStatement.beginningCash).toBe(
          previousBalanceSheet.cashAndCashEquivalents,
        )
        expect(year.cashFlowStatement.endingCash).toBe(
          year.balanceSheet.cashAndCashEquivalents,
        )
        expect(
          year.cashFlowStatement.beginningCash +
            year.cashFlowStatement.netChangeInCash,
        ).toBe(year.cashFlowStatement.endingCash)
        expect(year.cashFlowStatement.netIncome).toBe(
          year.incomeStatement.netIncome,
        )
      })

      it('rolls retained earnings forward after dividends', () => {
        const dividendsPaidAmount = -year.cashFlowStatement.dividendsPaid

        expect(
          previousBalanceSheet.retainedEarnings +
            year.incomeStatement.netIncome -
            dividendsPaidAmount,
        ).toBe(year.balanceSheet.retainedEarnings)
      })

      it('ties working capital changes to balance sheet movements', () => {
        const cashFlow = year.cashFlowStatement
        const balance = year.balanceSheet

        expect(cashFlow.changeInAccountsReceivable).toBe(
          previousBalanceSheet.accountsReceivable - balance.accountsReceivable,
        )
        expect(cashFlow.changeInInventory).toBe(
          previousBalanceSheet.inventory - balance.inventory,
        )
        expect(cashFlow.changeInOtherCurrentAssets).toBe(
          previousBalanceSheet.otherCurrentAssets - balance.otherCurrentAssets,
        )
        expect(cashFlow.changeInAccountsPayable).toBe(
          balance.accountsPayable - previousBalanceSheet.accountsPayable,
        )
        expect(cashFlow.changeInAccruedLiabilities).toBe(
          balance.accruedLiabilities - previousBalanceSheet.accruedLiabilities,
        )
      })

      it('ties property, equipment, and debt movements to cash flow', () => {
        const cashFlow = year.cashFlowStatement
        const balance = year.balanceSheet

        expect(cashFlow.depreciationAndAmortizationAddBack).toBe(
          -year.incomeStatement.depreciationAndAmortizationExpense,
        )
        expect(balance.propertyPlantAndEquipment).toBe(
          previousBalanceSheet.propertyPlantAndEquipment -
            cashFlow.capitalExpenditures -
            cashFlow.depreciationAndAmortizationAddBack,
        )
        expect(balance.shortTermDebt).toBe(
          previousBalanceSheet.shortTermDebt +
            cashFlow.shortTermDebtIssued +
            cashFlow.shortTermDebtRepaid,
        )
        expect(balance.longTermDebt).toBe(
          previousBalanceSheet.longTermDebt +
            cashFlow.longTermDebtIssued +
            cashFlow.longTermDebtRepaid,
        )
      })
    })
    }
  })
}

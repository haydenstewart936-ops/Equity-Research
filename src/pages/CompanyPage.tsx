import { Link, useLoaderData } from 'react-router'
import { DcfCalculator } from '../components/DcfCalculator'
import { FinancialRatiosTable } from '../components/FinancialRatiosTable'
import { FinancialStatementTabs } from '../components/FinancialStatementTabs'
import { calculateFinancialRatios } from '../lib/financialRatios'
import {
  formatSharePriceUsd,
  formatSharesInMillions,
} from '../lib/financialFormatting'
import type {
  AnnualFinancials,
  CompanyFinancialData,
} from '../types/financials'

function statementRow(
  years: AnnualFinancials[],
  label: string,
  getValue: (year: AnnualFinancials) => number,
  isSubtotal = false,
) {
  return { label, values: years.map(getValue), isSubtotal }
}

export function CompanyPage() {
  const company = useLoaderData() as CompanyFinancialData | null

  if (!company) {
    return (
      <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-900 sm:py-8">
        <section className="mx-auto max-w-5xl rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <h1 className="text-3xl font-semibold">Company not found</h1>
          <p className="mt-3 text-slate-600">There is no sample company for that ticker.</p>
          <Link className="mt-5 inline-block text-blue-700 underline hover:text-blue-800" to="/">
            Return to the home page
          </Link>
        </section>
      </main>
    )
  }

  const years = company.annualFinancials
  const latestYear = years[years.length - 1]
  const fiscalYears = years.map((year) => year.fiscalYearLabel)
  const financialRatios = calculateFinancialRatios(company)

  const tabs = [
    {
      id: 'income',
      label: 'Income statement',
      rows: [
        statementRow(years, 'Revenue', (year) => year.incomeStatement.revenue),
        statementRow(years, 'Cost of revenue', (year) => year.incomeStatement.costOfRevenue),
        statementRow(years, 'Gross profit', (year) => year.incomeStatement.grossProfit, true),
        statementRow(
          years,
          'Research and development expense',
          (year) => year.incomeStatement.researchAndDevelopmentExpense,
        ),
        statementRow(
          years,
          'Selling, general, and administrative expense',
          (year) => year.incomeStatement.sellingGeneralAndAdministrativeExpense,
        ),
        statementRow(
          years,
          'Depreciation and amortization expense',
          (year) => year.incomeStatement.depreciationAndAmortizationExpense,
        ),
        statementRow(years, 'Operating income', (year) => year.incomeStatement.operatingIncome, true),
        statementRow(years, 'Interest expense', (year) => year.incomeStatement.interestExpense),
        statementRow(
          years,
          'Income before taxes',
          (year) => year.incomeStatement.incomeBeforeTaxes,
          true,
        ),
        statementRow(years, 'Income tax expense', (year) => year.incomeStatement.incomeTaxExpense),
        statementRow(years, 'Net income', (year) => year.incomeStatement.netIncome, true),
      ],
    },
    {
      id: 'balance',
      label: 'Balance sheet',
      rows: [
        statementRow(years, 'Cash and cash equivalents', (year) => year.balanceSheet.cashAndCashEquivalents),
        statementRow(years, 'Accounts receivable', (year) => year.balanceSheet.accountsReceivable),
        statementRow(years, 'Inventory', (year) => year.balanceSheet.inventory),
        statementRow(years, 'Other current assets', (year) => year.balanceSheet.otherCurrentAssets),
        statementRow(years, 'Total current assets', (year) => year.balanceSheet.totalCurrentAssets, true),
        statementRow(
          years,
          'Property, plant, and equipment',
          (year) => year.balanceSheet.propertyPlantAndEquipment,
        ),
        statementRow(years, 'Other non-current assets', (year) => year.balanceSheet.otherNonCurrentAssets),
        statementRow(years, 'Total assets', (year) => year.balanceSheet.totalAssets, true),
        statementRow(years, 'Accounts payable', (year) => year.balanceSheet.accountsPayable),
        statementRow(years, 'Accrued liabilities', (year) => year.balanceSheet.accruedLiabilities),
        statementRow(years, 'Short-term debt', (year) => year.balanceSheet.shortTermDebt),
        statementRow(
          years,
          'Total current liabilities',
          (year) => year.balanceSheet.totalCurrentLiabilities,
          true,
        ),
        statementRow(years, 'Long-term debt', (year) => year.balanceSheet.longTermDebt),
        statementRow(years, 'Total liabilities', (year) => year.balanceSheet.totalLiabilities, true),
        statementRow(years, 'Common stock', (year) => year.balanceSheet.commonStock),
        statementRow(years, 'Retained earnings', (year) => year.balanceSheet.retainedEarnings),
        statementRow(
          years,
          "Total shareholders' equity",
          (year) => year.balanceSheet.totalShareholdersEquity,
          true,
        ),
        statementRow(
          years,
          'Total liabilities and equity',
          (year) => year.balanceSheet.totalLiabilitiesAndEquity,
          true,
        ),
      ],
    },
    {
      id: 'cash-flow',
      label: 'Cash flow statement',
      rows: [
        statementRow(years, 'Beginning cash', (year) => year.cashFlowStatement.beginningCash),
        statementRow(years, 'Net income', (year) => year.cashFlowStatement.netIncome),
        statementRow(
          years,
          'Depreciation and amortization add-back',
          (year) => year.cashFlowStatement.depreciationAndAmortizationAddBack,
        ),
        statementRow(
          years,
          'Change in accounts receivable',
          (year) => year.cashFlowStatement.changeInAccountsReceivable,
        ),
        statementRow(years, 'Change in inventory', (year) => year.cashFlowStatement.changeInInventory),
        statementRow(
          years,
          'Change in other current assets',
          (year) => year.cashFlowStatement.changeInOtherCurrentAssets,
        ),
        statementRow(
          years,
          'Change in accounts payable',
          (year) => year.cashFlowStatement.changeInAccountsPayable,
        ),
        statementRow(
          years,
          'Change in accrued liabilities',
          (year) => year.cashFlowStatement.changeInAccruedLiabilities,
        ),
        statementRow(
          years,
          'Net change in working capital',
          (year) => year.cashFlowStatement.netChangeInWorkingCapital,
          true,
        ),
        statementRow(
          years,
          'Net cash from operating activities',
          (year) => year.cashFlowStatement.netCashFromOperatingActivities,
          true,
        ),
        statementRow(years, 'Capital expenditures', (year) => year.cashFlowStatement.capitalExpenditures),
        statementRow(
          years,
          'Net cash from investing activities',
          (year) => year.cashFlowStatement.netCashFromInvestingActivities,
          true,
        ),
        statementRow(years, 'Short-term debt issued', (year) => year.cashFlowStatement.shortTermDebtIssued),
        statementRow(years, 'Short-term debt repaid', (year) => year.cashFlowStatement.shortTermDebtRepaid),
        statementRow(years, 'Long-term debt issued', (year) => year.cashFlowStatement.longTermDebtIssued),
        statementRow(years, 'Long-term debt repaid', (year) => year.cashFlowStatement.longTermDebtRepaid),
        statementRow(years, 'Dividends paid', (year) => year.cashFlowStatement.dividendsPaid),
        statementRow(
          years,
          'Net cash from financing activities',
          (year) => year.cashFlowStatement.netCashFromFinancingActivities,
          true,
        ),
        statementRow(years, 'Net change in cash', (year) => year.cashFlowStatement.netChangeInCash, true),
        statementRow(years, 'Ending cash', (year) => year.cashFlowStatement.endingCash, true),
      ],
    },
  ]

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-900 sm:py-8">
      <div className="mx-auto max-w-6xl">
        <Link className="text-sm font-medium text-blue-700 hover:text-blue-800 hover:underline" to="/">
          ← Equity Research home
        </Link>
        <section className="mt-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-3xl font-semibold tracking-tight">{company.name}</h1>
              <p className="mt-2 text-slate-600">
                {company.ticker} · {company.sector}
              </p>
            </div>
            <span className="rounded-md bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-900">
              Sample data
            </span>
          </div>
          <p className="mt-4 max-w-3xl text-slate-700">{company.description}</p>
          {latestYear && (
            <dl className="mt-6 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
              <div>
                <dt className="text-sm text-slate-500">
                  Sample share price · {latestYear.fiscalYearLabel} (USD per share)
                </dt>
                <dd className="mt-1 text-lg font-semibold">
                  {formatSharePriceUsd(latestYear.sampleSharePriceUSDPerShare)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-slate-500">
                  Diluted shares outstanding (millions of shares)
                </dt>
                <dd className="mt-1 text-lg font-semibold">
                  {formatSharesInMillions(latestYear.dilutedSharesOutstandingMillions)}
                </dd>
              </div>
            </dl>
          )}
        </section>
        <section className="mt-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <h2 className="mb-4 text-xl font-semibold">Financial statements</h2>
          <FinancialStatementTabs fiscalYears={fiscalYears} tabs={tabs} />
        </section>
        <FinancialRatiosTable ratios={financialRatios} />
        <DcfCalculator company={company} key={company.ticker} />
      </div>
    </main>
  )
}

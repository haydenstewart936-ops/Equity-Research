import { useState } from 'react'
import { Link } from 'react-router'
import { CompanyCompareTable } from '../components/CompanyCompareTable'
import {
  buildCompanyCompareTable,
  buildMarginComparisonChartData,
  getAvailableFiscalYears,
} from '../data/companyCompare'
import { sampleCompanies } from '../data/sampleCompanies'

export function ComparePage() {
  const fiscalYears = getAvailableFiscalYears(sampleCompanies)
  const [selectedYear, setSelectedYear] = useState<number>(
    fiscalYears[0] ?? 2025,
  )

  const table = buildCompanyCompareTable(selectedYear, sampleCompanies)
  const chartData = buildMarginComparisonChartData(
    selectedYear,
    sampleCompanies,
  )

  return (
    <main className="min-h-screen bg-slate-50 px-6 py-8 text-slate-900 sm:py-12">
      <div className="mx-auto max-w-6xl">
        <Link className="text-sm font-medium text-blue-700 hover:underline" to="/">
          ← Equity Research home
        </Link>

        <section className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-3xl font-semibold tracking-tight">
                Compare sample companies
              </h1>
              <p className="mt-2 max-w-3xl text-slate-600">
                Side-by-side financial ratios for the three fictional sample
                companies. Real SEC EDGAR filing data (Apple) is kept separate
                on{' '}
                <Link className="font-medium text-blue-700 hover:underline" to="/sec/AAPL">
                  /sec/AAPL
                </Link>
                .
              </p>
            </div>
            <span className="rounded-full bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-900">
              Sample data
            </span>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-5">
            <label
              className="text-sm font-medium text-slate-800"
              htmlFor="compare-fiscal-year"
            >
              Fiscal year
            </label>
            <select
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-200"
              id="compare-fiscal-year"
              onChange={(event) => setSelectedYear(Number(event.target.value))}
              value={selectedYear}
            >
              {fiscalYears.map((year) => (
                <option key={year} value={year}>
                  FY {year}
                </option>
              ))}
            </select>
          </div>
        </section>

        <section className="mt-8 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          <CompanyCompareTable chartData={chartData} table={table} />
        </section>
      </div>
    </main>
  )
}

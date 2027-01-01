import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { CompanyCompareTable } from '../components/CompanyCompareTable'
import { SecCompanyCompare } from '../components/SecCompanyCompare'
import {
  buildCompanyCompareTable,
  buildMarginComparisonChartData,
  getAvailableFiscalYears,
} from '../data/companyCompare'
import { sampleCompanies } from '../data/sampleCompanies'
import {
  DEFAULT_SEC_COMPARE_TICKERS,
  formatCompareTickersParam,
  parseCompareTickersParam,
} from '../data/secCompare'

type CompareMode = 'sec' | 'sample'

export function ComparePage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const mode: CompareMode =
    searchParams.get('mode') === 'sec' ? 'sec' : 'sample'

  const parsedTickers = parseCompareTickersParam(searchParams.get('tickers'))
  const activeSecTickers =
    parsedTickers.length > 0 ? parsedTickers : [...DEFAULT_SEC_COMPARE_TICKERS]

  const fiscalYears = getAvailableFiscalYears(sampleCompanies)
  const [selectedYear, setSelectedYear] = useState<number>(
    fiscalYears[0] ?? 2025,
  )

  const table = buildCompanyCompareTable(selectedYear, sampleCompanies)
  const chartData = buildMarginComparisonChartData(
    selectedYear,
    sampleCompanies,
  )

  function handleModeChange(nextMode: CompareMode) {
    if (nextMode === 'sec') {
      const nextTickers =
        parsedTickers.length > 0
          ? parsedTickers
          : [...DEFAULT_SEC_COMPARE_TICKERS]
      setSearchParams({
        mode: 'sec',
        tickers: formatCompareTickersParam(nextTickers),
      })
      return
    }

    setSearchParams({ mode: 'sample' })
  }

  function handleSecTickersChange(nextTickers: string[]) {
    setSearchParams(
      {
        mode: 'sec',
        ...(nextTickers.length > 0
          ? { tickers: formatCompareTickersParam(nextTickers) }
          : {}),
      },
      { replace: true },
    )
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-900 sm:py-8">
      <div className="mx-auto max-w-6xl">
        <Link className="text-sm font-medium text-blue-700 hover:text-blue-800 hover:underline" to="/">
          ← Equity Research home
        </Link>

        <section
          className={`mt-6 rounded-xl border bg-white p-4 shadow-sm sm:p-5 ${
            mode === 'sec' ? 'border-emerald-200' : 'border-slate-200'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-3xl font-semibold tracking-tight">
                {mode === 'sec'
                  ? 'Compare public companies (SEC EDGAR)'
                  : 'Compare sample companies'}
              </h1>
              <p className="mt-2 max-w-3xl text-slate-600">
                {mode === 'sec'
                  ? 'Compare 2–4 real U.S. public companies side by side using their latest annual Form 10-K filings. Real SEC EDGAR data is never mixed with fictional sample companies.'
                  : 'Side-by-side financial ratios for the three fictional sample companies. Real SEC EDGAR filing data is kept separate in the Real SEC EDGAR mode.'}
              </p>
            </div>
            {mode === 'sec' ? (
              <span className="rounded-md bg-emerald-100 px-3 py-1 text-sm font-semibold text-emerald-900">
                SEC EDGAR filing data
              </span>
            ) : (
              <span className="rounded-md bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-900">
                Sample data
              </span>
            )}
          </div>

          <div
            aria-label="Comparison data source"
            className="mt-6 flex flex-wrap gap-2 border-t border-slate-100 pt-5"
            role="tablist"
          >
            <button
              aria-selected={mode === 'sec'}
              className={`inline-flex items-center gap-2 rounded-md border px-3.5 py-2 text-sm font-medium transition-colors ${
                mode === 'sec'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
              onClick={() => handleModeChange('sec')}
              role="tab"
              type="button"
            >
              Real SEC EDGAR companies
              <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-900">
                SEC EDGAR filing data
              </span>
            </button>
            <button
              aria-selected={mode === 'sample'}
              className={`inline-flex items-center gap-2 rounded-md border px-3.5 py-2 text-sm font-medium transition-colors ${
                mode === 'sample'
                  ? 'border-amber-500 bg-amber-50 text-amber-950'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
              onClick={() => handleModeChange('sample')}
              role="tab"
              type="button"
            >
              Fictional sample companies
              <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                Sample data
              </span>
            </button>
          </div>

          {mode === 'sample' && (
            <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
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
          )}
        </section>

        <section className="mt-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          {mode === 'sec' ? (
            <SecCompanyCompare
              onTickersChange={handleSecTickersChange}
              tickers={activeSecTickers}
            />
          ) : (
            <CompanyCompareTable chartData={chartData} table={table} />
          )}
        </section>
      </div>
    </main>
  )
}

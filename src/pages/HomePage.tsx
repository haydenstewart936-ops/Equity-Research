import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { searchSampleCompanies } from '../data/companySearch'
import { SecFetchError } from '../data/secIncomeStatement'
import {
  SEC_SEARCH_DEBOUNCE_MS,
  searchSecCompanies,
  shouldRunSecSearch,
} from '../data/secMultiCompany'
import type { SecTickerSearchMatch } from '../types/secMultiCompany'

const SEC_APPLE_SEARCH_TERMS = ['Apple', 'Apple Inc.', 'AAPL', '0000320193']

function matchesSecApple(query: string): boolean {
  const normalized = query.trim().toLowerCase()
  if (!normalized) return true
  return SEC_APPLE_SEARCH_TERMS.some((term) =>
    term.toLowerCase().includes(normalized),
  )
}

type LiveSecSearchResult =
  | { query: string; status: 'success'; matches: SecTickerSearchMatch[] }
  | {
      query: string
      status: 'rate-limit'
      message: string
      retryAfterSeconds: number | null
    }
  | { query: string; status: 'error'; message: string }

export function HomePage() {
  const [query, setQuery] = useState('')
  const [secSearchResult, setSecSearchResult] =
    useState<LiveSecSearchResult | null>(null)

  const trimmedQuery = query.trim()
  const results = searchSampleCompanies(query)
  const showSecApple = matchesSecApple(query)
  const shouldSearchLiveSec = shouldRunSecSearch(trimmedQuery)

  useEffect(() => {
    if (!shouldRunSecSearch(trimmedQuery)) return

    const controller = new AbortController()
    let active = true

    const timerId = window.setTimeout(() => {
      async function runSearch() {
        try {
          const matches = await searchSecCompanies(trimmedQuery, {
            signal: controller.signal,
          })
          if (active) {
            setSecSearchResult({
              query: trimmedQuery,
              status: 'success',
              matches,
            })
          }
        } catch (error) {
          if (
            !active ||
            (error instanceof DOMException && error.name === 'AbortError')
          ) {
            return
          }

          if (error instanceof SecFetchError && error.kind === 'rate-limit') {
            setSecSearchResult({
              query: trimmedQuery,
              status: 'rate-limit',
              message: error.message,
              retryAfterSeconds: error.retryAfterSeconds,
            })
            return
          }

          setSecSearchResult({
            query: trimmedQuery,
            status: 'error',
            message:
              error instanceof SecFetchError
                ? error.message
                : 'Unable to search SEC EDGAR right now.',
          })
        }
      }

      void runSearch()
    }, SEC_SEARCH_DEBOUNCE_MS)

    return () => {
      active = false
      window.clearTimeout(timerId)
      controller.abort()
    }
  }, [trimmedQuery])

  const currentSecResult =
    shouldSearchLiveSec && secSearchResult?.query === trimmedQuery
      ? secSearchResult
      : null
  const isSearchingSec = shouldSearchLiveSec && !currentSecResult

  const liveMatches =
    currentSecResult?.status === 'success'
      ? currentSecResult.matches.filter(
          (match) => !(showSecApple && match.ticker.toUpperCase() === 'AAPL'),
        )
      : []

  const showSecSection =
    showSecApple ||
    isSearchingSec ||
    liveMatches.length > 0 ||
    currentSecResult?.status === 'rate-limit' ||
    currentSecResult?.status === 'error'

  const hasAnyResults =
    showSecApple ||
    liveMatches.length > 0 ||
    results.length > 0 ||
    isSearchingSec ||
    currentSecResult?.status === 'rate-limit' ||
    currentSecResult?.status === 'error'

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-900 sm:py-8">
      <div className="mx-auto max-w-5xl">
        <p className="mb-3 text-sm font-medium text-slate-500">
          Fictional sample companies and real SEC EDGAR filing data are labeled separately.
        </p>
        <h1 className="text-4xl font-semibold tracking-tight">Equity Research</h1>

        <section className="mt-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <label className="block text-sm font-medium text-slate-800" htmlFor="company-search">
            Search by company name, ticker, or CIK
          </label>
          <input
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-200 sm:max-w-xl"
            id="company-search"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Try Microsoft, MSFT, Walmart, Apple, or Cedar Vale"
            type="search"
            value={query}
          />
          <p className="mt-2 text-xs text-slate-500">
            Type 2+ characters to search all U.S. public companies in SEC EDGAR alongside fictional sample companies.
          </p>
        </section>

        {!hasAnyResults && (
          <p className="mt-6 rounded-md border border-slate-200 bg-white p-4 text-slate-700 shadow-sm" role="status">
            No results found. Try another company name, ticker, or CIK.
          </p>
        )}

        {showSecSection && (
          <section
            aria-labelledby="sec-edgar-heading"
            className="mt-6 rounded-xl border border-emerald-200 bg-white p-4 shadow-sm sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-semibold text-slate-900" id="sec-edgar-heading">
                Real SEC EDGAR filing data
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  className="inline-flex items-center gap-2 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-sm font-medium text-emerald-950 hover:bg-emerald-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
                  to="/compare?mode=sec"
                >
                  Compare SEC companies
                </Link>
                <span className="rounded-md bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-900">
                  SEC EDGAR filing data
                </span>
              </div>
            </div>
            <p className="mt-2 text-slate-600">
              View five fiscal years of audited annual statements reported directly in SEC Form 10-K filings.
            </p>

            {showSecApple && (
              <div className="mt-5">
                <Link
                  className="block max-w-md rounded-lg border border-emerald-200 bg-emerald-50/40 p-4 hover:border-emerald-500 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
                  to="/sec/AAPL"
                >
                  <span className="block font-semibold text-slate-900">Apple Inc.</span>
                  <span className="mt-1 block text-sm text-slate-600">
                    AAPL · CIK 0000320193 · Income statement, balance sheet &amp; cash flow
                  </span>
                  <span className="mt-3 inline-block rounded-md bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-900">
                    SEC EDGAR filing data
                  </span>
                </Link>
              </div>
            )}

            {isSearchingSec && (
              <p className="mt-5 text-sm text-slate-600" role="status">
                Searching SEC EDGAR companies…
              </p>
            )}

            {currentSecResult?.status === 'rate-limit' && (
              <div
                className="mt-5 rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
                role="alert"
              >
                <p className="font-semibold">SEC EDGAR rate limit reached</p>
                <p className="mt-1">
                  {currentSecResult.message}
                  {currentSecResult.retryAfterSeconds !== null
                    ? ` Try again in about ${currentSecResult.retryAfterSeconds} seconds.`
                    : ''}
                </p>
              </div>
            )}

            {currentSecResult?.status === 'error' && (
              <div
                className="mt-5 rounded-md border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700"
                role="status"
              >
                Live SEC EDGAR search is unavailable right now ({currentSecResult.message}). Sample company search still works below.
              </div>
            )}

            {liveMatches.length > 0 && (
              <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                {liveMatches.map((company) => (
                  <li key={`${company.cik}-${company.ticker}`}>
                    <Link
                      className="block rounded-lg border border-emerald-200 bg-emerald-50/40 p-4 hover:border-emerald-500 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
                      to={`/sec/${encodeURIComponent(company.ticker)}`}
                    >
                      <span className="block font-semibold text-slate-900">
                        {company.title}
                      </span>
                      <span className="mt-1 block text-sm text-slate-600">
                        {company.ticker} · CIK {company.cik} · Form 10-K income statement
                      </span>
                      <span className="mt-3 inline-block rounded-md bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-900">
                        SEC EDGAR filing data
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {results.length > 0 && (
          <section className="mt-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-semibold">Fictional sample companies</h2>
              <Link
                className="inline-flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-sm font-medium text-amber-950 hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700"
                to="/compare"
              >
                Compare sample companies
                <span className="rounded-md bg-amber-200/80 px-2 py-0.5 text-xs font-semibold text-amber-950">
                  Sample data
                </span>
              </Link>
            </div>
            <p className="mt-2 text-slate-600">
              Open a fictional company profile and its five years of sample statements.
            </p>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
              {results.map((company) => (
                <li key={company.ticker}>
                  <Link
                    className="block rounded-lg border border-slate-200 p-4 hover:border-blue-500 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                    to={`/companies/${company.ticker}`}
                  >
                    <span className="block font-semibold text-slate-900">{company.name}</span>
                    <span className="mt-1 block text-sm text-slate-600">
                      {company.ticker} · {company.sector}
                    </span>
                    <span className="mt-3 inline-block rounded-md bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
                      Sample data
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  )
}

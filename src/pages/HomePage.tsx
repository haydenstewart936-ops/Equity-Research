import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { WatchlistSection } from '../components/WatchlistSection'
import { SecFetchError } from '../data/secIncomeStatement'
import {
  SEC_SEARCH_DEBOUNCE_MS,
  searchSecCompanies,
  shouldRunSecSearch,
} from '../data/secMultiCompany'
import type { SecTickerSearchMatch } from '../types/secMultiCompany'

const FEATURED_COMPANIES: ReadonlyArray<{
  ticker: string
  name: string
  note: string
}> = [
  {
    ticker: 'AAPL',
    name: 'Apple Inc.',
    note: '3 statements, snapshots, charts & DCF',
  },
  {
    ticker: 'MSFT',
    name: 'Microsoft Corp.',
    note: 'Income, balance sheet, cash flow & DCF',
  },
  {
    ticker: 'WMT',
    name: 'Walmart Inc.',
    note: 'January fiscal year-end · Form 10-K',
  },
  {
    ticker: 'NVDA',
    name: 'NVIDIA Corp.',
    note: 'High-growth semiconductor benchmark',
  },
  {
    ticker: 'JPM',
    name: 'JPMorgan Chase & Co.',
    note: 'Financial institution · 10-K statements',
  },
]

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
    currentSecResult?.status === 'success' ? currentSecResult.matches : []

  return (
    <main className="min-h-screen bg-canvas px-4 py-6 text-ink sm:py-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="inline-block rounded-md border border-olive-border bg-olive-soft px-2.5 py-0.5 text-xs font-semibold text-olive">
              SEC EDGAR filing data
            </span>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
              Public company research
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">
              Five fiscal years of audited U.S. Form 10-K financial statements,
              ratios, charts, CSV exports, and editable DCF models sourced directly
              from SEC EDGAR.
            </p>
          </div>
          <Link
            className="inline-flex items-center gap-1.5 rounded-md border border-olive-border bg-olive-soft px-3.5 py-2 text-sm font-medium text-olive transition-colors hover:border-olive hover:bg-olive hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive"
            to="/compare"
          >
            Compare companies →
          </Link>
        </header>

        <WatchlistSection />

        <section className="rounded-lg border border-rule bg-surface p-4 shadow-sm sm:p-5">
          <label
            className="block text-sm font-medium text-ink"
            htmlFor="company-search"
          >
            Search SEC EDGAR by company name, ticker, or CIK
          </label>
          <input
            className="mt-1.5 w-full rounded-md border border-rule-strong bg-surface px-3 py-2 text-sm outline-none focus:border-olive focus:ring-2 focus:ring-olive-soft sm:max-w-xl"
            id="company-search"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Try Microsoft, MSFT, Walmart, NVDA, or BRK.B"
            type="search"
            value={query}
          />
          <p className="mt-1.5 text-xs text-ink-subtle">
            Type 2+ characters to search the live SEC EDGAR company directory.
          </p>

          {isSearchingSec && (
            <p className="mt-4 text-sm text-ink-muted" role="status">
              Searching SEC EDGAR companies…
            </p>
          )}

          {currentSecResult?.status === 'rate-limit' && (
            <div
              className="mt-4 rounded-md border border-ochre-border bg-ochre-soft p-3 text-sm text-ochre"
              role="alert"
            >
              <p className="font-semibold">SEC EDGAR rate limit reached</p>
              <p className="mt-0.5">
                {currentSecResult.message}
                {currentSecResult.retryAfterSeconds !== null
                  ? ` Try again in about ${currentSecResult.retryAfterSeconds} seconds.`
                  : ''}
              </p>
            </div>
          )}

          {currentSecResult?.status === 'error' && (
            <div
              className="mt-4 rounded-md border border-brick-border bg-brick-soft p-3 text-sm text-brick"
              role="status"
            >
              Live SEC EDGAR search is unavailable right now (
              {currentSecResult.message}).
            </div>
          )}

          {currentSecResult?.status === 'success' && liveMatches.length === 0 && (
            <p
              className="mt-4 rounded-md border border-rule bg-surface-subtle p-3 text-sm text-ink-muted"
              role="status"
            >
              No SEC EDGAR companies matched &ldquo;{trimmedQuery}&rdquo;.
            </p>
          )}

          {liveMatches.length > 0 && (
            <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
              {liveMatches.map((company) => (
                <li key={`${company.cik}-${company.ticker}`}>
                  <Link
                    className="block rounded-md border border-olive-border bg-olive-soft/40 p-3 transition-colors hover:border-olive hover:bg-olive-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive"
                    to={`/sec/${encodeURIComponent(company.ticker)}`}
                  >
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate font-semibold text-ink">
                        {company.title}
                      </span>
                      <span className="shrink-0 text-xs font-semibold text-olive">
                        {company.ticker}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-xs text-ink-muted">
                      CIK {company.cik} · Form 10-K filings
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section
          aria-labelledby="featured-companies-heading"
          className="rounded-lg border border-rule bg-surface p-4 shadow-sm sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              className="text-lg font-semibold text-ink"
              id="featured-companies-heading"
            >
              Featured companies
            </h2>
            <Link
              className="text-xs font-medium text-olive hover:text-olive-hover hover:underline"
              to="/compare?mode=sec&tickers=AAPL,MSFT,WMT,NVDA"
            >
              Compare AAPL, MSFT, WMT &amp; NVDA →
            </Link>
          </div>
          <ul className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURED_COMPANIES.map((company) => (
              <li key={company.ticker}>
                <Link
                  className="block rounded-md border border-rule bg-canvas/60 p-3.5 transition-colors hover:border-olive hover:bg-olive-soft/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive"
                  to={`/sec/${company.ticker}`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold text-ink">{company.name}</span>
                    <span className="text-xs font-semibold text-olive">
                      {company.ticker}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">{company.note}</p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  )
}

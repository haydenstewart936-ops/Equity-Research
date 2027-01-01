import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import {
  InsiderFilingsPanel,
  RecentFilingsTable,
  type RecentFilingsFeedState,
} from '../components/RecentFilingsFeed'
import { WatchlistSection } from '../components/WatchlistSection'
import {
  fetchSecRecentFilings,
  splitRecentFilings,
} from '../data/secFilings'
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
  shortLabel: string
}> = [
  { ticker: 'AAPL', name: 'Apple Inc.', shortLabel: 'Statements & DCF' },
  { ticker: 'MSFT', name: 'Microsoft Corp.', shortLabel: 'Statements & DCF' },
  { ticker: 'WMT', name: 'Walmart Inc.', shortLabel: 'Jan FY · Form 10-K' },
  { ticker: 'NVDA', name: 'NVIDIA Corp.', shortLabel: 'Semiconductors' },
  { ticker: 'JPM', name: 'JPMorgan Chase', shortLabel: 'Bank · 10-K' },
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

function toFilingsErrorState(
  error: unknown,
): Exclude<RecentFilingsFeedState, { status: 'loading' | 'success' }> {
  if (error instanceof SecFetchError && error.kind === 'rate-limit') {
    return {
      status: 'rate-limit',
      message: error.message,
      retryAfterSeconds: error.retryAfterSeconds,
    }
  }

  return {
    status: 'error',
    message:
      error instanceof SecFetchError
        ? error.message
        : 'Unable to load recent SEC filings right now.',
    httpStatus: error instanceof SecFetchError ? error.status : null,
  }
}

export function HomePage() {
  const [query, setQuery] = useState('')
  const [secSearchResult, setSecSearchResult] =
    useState<LiveSecSearchResult | null>(null)
  const [filingsState, setFilingsState] = useState<RecentFilingsFeedState>({
    status: 'loading',
  })

  const mountedRef = useRef(true)
  const filingsControllerRef = useRef<AbortController | null>(null)

  const loadRecentFilings = useCallback(async () => {
    filingsControllerRef.current?.abort()
    const controller = new AbortController()
    filingsControllerRef.current = controller

    setFilingsState({ status: 'loading' })
    try {
      const response = await fetchSecRecentFilings({
        signal: controller.signal,
      })
      if (mountedRef.current) {
        setFilingsState({ status: 'success', filings: response.filings })
      }
    } catch (error) {
      if (
        !mountedRef.current ||
        (error instanceof DOMException && error.name === 'AbortError')
      ) {
        return
      }
      setFilingsState(toFilingsErrorState(error))
    } finally {
      if (filingsControllerRef.current === controller) {
        filingsControllerRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true
    const controller = new AbortController()
    filingsControllerRef.current = controller

    async function loadInitialFilings() {
      try {
        const response = await fetchSecRecentFilings({
          signal: controller.signal,
        })
        if (mountedRef.current) {
          setFilingsState({ status: 'success', filings: response.filings })
        }
      } catch (error) {
        if (
          !mountedRef.current ||
          (error instanceof DOMException && error.name === 'AbortError')
        ) {
          return
        }
        setFilingsState(toFilingsErrorState(error))
      } finally {
        if (filingsControllerRef.current === controller) {
          filingsControllerRef.current = null
        }
      }
    }

    void loadInitialFilings()

    return () => {
      mountedRef.current = false
      filingsControllerRef.current?.abort()
      filingsControllerRef.current = null
    }
  }, [])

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

  const { corporateFilings, insiderFilings } = useMemo(
    () =>
      filingsState.status === 'success'
        ? splitRecentFilings(filingsState.filings)
        : { corporateFilings: [], insiderFilings: [] },
    [filingsState],
  )

  return (
    <main className="min-h-screen bg-canvas px-4 py-6 text-ink">
      <div className="mx-auto max-w-7xl">
        <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
          <div className="space-y-5 lg:col-span-8">
            <section className="rounded-lg border border-rule bg-surface p-4 shadow-sm sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
                      Public company research
                    </h1>
                    <span className="inline-block rounded-md border border-olive-border bg-olive-soft px-2 py-0.5 text-[11px] font-semibold text-olive">
                      SEC EDGAR
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">
                    Five fiscal years of Form 10-K financial statements, ratios,
                    charts, CSV exports, and editable DCF models.
                  </p>
                </div>
                <Link
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-olive-border bg-olive-soft px-3 py-1.5 text-xs font-medium text-olive transition-colors hover:border-olive hover:bg-olive hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive"
                  to="/compare"
                >
                  Compare →
                </Link>
              </div>

              <div className="mt-4">
                <label className="sr-only" htmlFor="company-search">
                  Search SEC EDGAR by company name, ticker, or CIK
                </label>
                <input
                  className="w-full rounded-md border border-rule-strong bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-olive focus:ring-2 focus:ring-olive-soft"
                  id="company-search"
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search SEC EDGAR by company name, ticker, or CIK (e.g., MSFT, Walmart, BRK.B)"
                  type="search"
                  value={query}
                />
              </div>

              {isSearchingSec && (
                <p className="mt-3 text-xs text-ink-muted" role="status">
                  Searching SEC EDGAR companies…
                </p>
              )}

              {currentSecResult?.status === 'rate-limit' && (
                <div
                  className="mt-3 rounded-md border border-ochre-border bg-ochre-soft p-3 text-xs text-ochre"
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
                  className="mt-3 rounded-md border border-brick-border bg-brick-soft p-3 text-xs text-brick"
                  role="status"
                >
                  Live SEC EDGAR search is unavailable right now (
                  {currentSecResult.message}).
                </div>
              )}

              {currentSecResult?.status === 'success' &&
                liveMatches.length === 0 && (
                  <p
                    className="mt-3 rounded-md border border-rule bg-surface-subtle p-3 text-xs text-ink-muted"
                    role="status"
                  >
                    No SEC EDGAR companies matched &ldquo;{trimmedQuery}&rdquo;.
                  </p>
                )}

              {liveMatches.length > 0 && (
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {liveMatches.map((company) => (
                    <li key={`${company.cik}-${company.ticker}`}>
                      <Link
                        className="block rounded-md border border-olive-border bg-olive-soft/40 p-2.5 transition-colors hover:border-olive hover:bg-olive-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive"
                        to={`/sec/${encodeURIComponent(company.ticker)}`}
                      >
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-sm font-semibold text-ink">
                            {company.title}
                          </span>
                          <span className="shrink-0 text-xs font-semibold text-olive">
                            {company.ticker}
                          </span>
                        </span>
                        <span className="mt-0.5 block text-[11px] tabular-nums text-ink-muted">
                          CIK {company.cik} · Form 10-K filings
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-labelledby="featured-companies-heading">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h2
                  className="text-base font-semibold text-ink"
                  id="featured-companies-heading"
                >
                  Featured companies
                </h2>
                <Link
                  className="text-xs font-medium text-olive hover:text-olive-hover hover:underline"
                  to="/compare?tickers=AAPL,MSFT,WMT,NVDA"
                >
                  Compare AAPL, MSFT, WMT &amp; NVDA →
                </Link>
              </div>
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {FEATURED_COMPANIES.map((company) => (
                  <li key={company.ticker}>
                    <Link
                      className="block h-full rounded-md border border-rule bg-surface p-3 shadow-sm transition-colors hover:border-olive hover:bg-olive-soft/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive"
                      to={`/sec/${company.ticker}`}
                    >
                      <span className="block text-sm font-semibold text-olive">
                        {company.ticker}
                      </span>
                      <span className="mt-0.5 block truncate text-xs font-medium text-ink">
                        {company.name}
                      </span>
                      <span className="mt-1 block truncate text-[11px] text-ink-subtle">
                        {company.shortLabel}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>

            <RecentFilingsTable
              filings={corporateFilings}
              onRetry={() => void loadRecentFilings()}
              state={filingsState}
            />
          </div>

          <aside
            aria-label="Watchlist and insider filings"
            className="space-y-5 lg:col-span-4"
          >
            <WatchlistSection />
            <InsiderFilingsPanel
              filings={insiderFilings}
              onRetry={() => void loadRecentFilings()}
              state={filingsState}
            />
          </aside>
        </div>
      </div>
    </main>
  )
}

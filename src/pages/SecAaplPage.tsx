import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { SecBalanceSheetChart } from '../components/SecBalanceSheetChart'
import { SecCashFlowChart } from '../components/SecCashFlowChart'
import { SecDcfPanel } from '../components/SecDcfPanel'
import { SecIncomeStatementTable } from '../components/SecIncomeStatementTable'
import { SecStatementTable } from '../components/SecStatementTable'
import {
  MarketQuoteBanner,
  type MarketQuoteState,
} from '../components/MarketQuoteBanner'
import { CompanyFilingsTab } from '../components/CompanyFilingsTab'
import { ResearchNotesDrawer } from '../components/ResearchNotesDrawer'
import { WatchlistButton } from '../components/WatchlistButton'
import {
  fetchMarketQuote,
  MarketQuoteFetchError,
} from '../data/marketQuote'
import { sortRecentYears } from '../data/secShared'
import { loadDefaultDisplayUnit } from '../data/userPreferences'
import {
  fetchAaplIncomeStatement,
  SecFetchError,
  type SecDisplayUnit,
} from '../data/secIncomeStatement'
import {
  fetchAaplBalanceSheet,
  fetchAaplCashFlow,
  mapSecBalanceSheet,
  mapSecCashFlowStatement,
} from '../data/secStatements'
import type {
  SecAaplBalanceSheetResponse,
  SecAaplCashFlowStatementResponse,
  SecAaplIncomeStatementResponse,
} from '../types/sec'

type StatementTabId = 'income' | 'balance' | 'cashFlow'
type PageTabId = StatementTabId | 'dcf' | 'filings'

type LoadState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; data: T }
  | {
      status: 'rate-limit'
      message: string
      retryAfterSeconds: number | null
    }
  | {
      status: 'error'
      message: string
      kind: 'http' | 'network' | 'invalid-response'
      httpStatus: number | null
    }

const TAB_CONFIG: ReadonlyArray<{
  id: PageTabId
  label: string
  endpoint: string
  loadingLabel: string
}> = [
  {
    id: 'income',
    label: 'Income statement',
    endpoint: '/api/aapl/income-statement',
    loadingLabel: 'income statement',
  },
  {
    id: 'balance',
    label: 'Balance sheet',
    endpoint: '/api/aapl/balance-sheet',
    loadingLabel: 'balance sheet',
  },
  {
    id: 'cashFlow',
    label: 'Cash flow statement',
    endpoint: '/api/aapl/cash-flow',
    loadingLabel: 'cash flow statement',
  },
  {
    id: 'dcf',
    label: 'DCF valuation',
    endpoint: '/api/aapl/income-statement, balance-sheet & cash-flow',
    loadingLabel: 'financial statements for DCF valuation',
  },
  {
    id: 'filings',
    label: 'Filings',
    endpoint: '/api/sec/AAPL/filings',
    loadingLabel: 'SEC filings',
  },
]

function LoadingSkeleton({ label }: { label: string }) {
  return (
    <div aria-live="polite" className="space-y-4" role="status">
      <p className="text-sm font-medium text-slate-700">
        Loading Apple SEC EDGAR {label} data…
      </p>
      <div className="animate-pulse space-y-3 rounded-lg border border-slate-200 p-4">
        <div className="h-5 w-1/3 rounded bg-slate-200" />
        <div className="h-10 w-full rounded bg-slate-100" />
        <div className="h-10 w-full rounded bg-slate-100" />
        <div className="h-10 w-full rounded bg-slate-100" />
      </div>
    </div>
  )
}

function RateLimitNotice({
  message,
  retryAfterSeconds,
  onRetry,
}: {
  message: string
  retryAfterSeconds: number | null
  onRetry: () => void
}) {
  return (
    <div
      className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950"
      role="alert"
    >
      <h2 className="text-lg font-semibold">SEC EDGAR rate limit reached</h2>
      <p className="mt-2 text-sm">{message}</p>
      {retryAfterSeconds !== null && (
        <p className="mt-1 text-sm">
          Suggested wait time:{' '}
          <span className="font-semibold">
            {retryAfterSeconds} {retryAfterSeconds === 1 ? 'second' : 'seconds'}
          </span>
          .
        </p>
      )}
      <button
        className="mt-4 rounded-md bg-amber-900 px-4 py-2 text-sm font-medium text-white hover:bg-amber-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-900"
        onClick={onRetry}
        type="button"
      >
        Try again
      </button>
    </div>
  )
}

function ErrorNotice({
  message,
  kind,
  httpStatus,
  endpoint,
  onRetry,
}: {
  message: string
  kind: 'http' | 'network' | 'invalid-response'
  httpStatus: number | null
  endpoint: string
  onRetry: () => void
}) {
  return (
    <div
      className="rounded-lg border border-rose-300 bg-rose-50 p-4 text-rose-950"
      role="alert"
    >
      <h2 className="text-lg font-semibold">Could not load SEC filing data</h2>
      <p className="mt-2 text-sm">{message}</p>
      {httpStatus !== null && (
        <p className="mt-1 text-xs text-rose-800">HTTP status: {httpStatus}</p>
      )}
      {kind === 'invalid-response' && (
        <p className="mt-2 text-xs text-rose-900">
          Note: <code className="rounded bg-rose-100 px-1 py-0.5">{endpoint}</code>{' '}
          is a server endpoint and must be running (for example on Vercel or with{' '}
          <code className="rounded bg-rose-100 px-1 py-0.5">vercel dev</code>).
        </p>
      )}
      <button
        className="mt-4 rounded-md bg-rose-900 px-4 py-2 text-sm font-medium text-white hover:bg-rose-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-900"
        onClick={onRetry}
        type="button"
      >
        Try again
      </button>
    </div>
  )
}

function toFailureState(error: unknown): Exclude<
  LoadState<never>,
  { status: 'idle' | 'loading' | 'success' }
> {
  if (error instanceof SecFetchError && error.kind === 'rate-limit') {
    return {
      status: 'rate-limit',
      message: error.message,
      retryAfterSeconds: error.retryAfterSeconds,
    }
  }

  if (error instanceof SecFetchError) {
    return {
      status: 'error',
      message: error.message,
      kind:
        error.kind === 'network' || error.kind === 'invalid-response'
          ? error.kind
          : 'http',
      httpStatus: error.status,
    }
  }

  return {
    status: 'error',
    message: 'An unexpected error occurred while loading SEC filing data.',
    kind: 'http',
    httpStatus: null,
  }
}

function toQuoteErrorState(
  error: unknown,
): Exclude<MarketQuoteState, { status: 'loading' | 'success' }> {
  if (error instanceof MarketQuoteFetchError) {
    return {
      status: 'error',
      kind: error.kind,
      message: error.message,
      retryAfterSeconds: error.retryAfterSeconds,
    }
  }
  return {
    status: 'error',
    kind: 'http',
    message: 'Unable to load market quote.',
    retryAfterSeconds: null,
  }
}

export function SecAaplPage() {
  const [activeTab, setActiveTab] = useState<PageTabId>('income')
  const [unit, setUnit] = useState<SecDisplayUnit>(() =>
    loadDefaultDisplayUnit(),
  )
  const [notesOpen, setNotesOpen] = useState(false)
  const [quoteState, setQuoteState] = useState<MarketQuoteState>({
    status: 'loading',
  })
  const quoteControllerRef = useRef<AbortController | null>(null)
  const [incomeState, setIncomeState] = useState<
    LoadState<SecAaplIncomeStatementResponse>
  >({ status: 'loading' })
  const [balanceState, setBalanceState] = useState<
    LoadState<SecAaplBalanceSheetResponse>
  >({ status: 'idle' })
  const [cashFlowState, setCashFlowState] = useState<
    LoadState<SecAaplCashFlowStatementResponse>
  >({ status: 'idle' })

  const mountedRef = useRef(true)
  const inFlightRef = useRef<Set<StatementTabId>>(new Set())
  const controllersRef = useRef<Partial<Record<StatementTabId, AbortController>>>(
    {},
  )

  const loadTab = useCallback(async (tab: StatementTabId) => {
    if (inFlightRef.current.has(tab)) return

    const controller = new AbortController()
    controllersRef.current[tab] = controller
    inFlightRef.current.add(tab)

    try {
      if (tab === 'income') {
        setIncomeState({ status: 'loading' })
        const data = await fetchAaplIncomeStatement({ signal: controller.signal })
        if (mountedRef.current) setIncomeState({ status: 'success', data })
      } else if (tab === 'balance') {
        setBalanceState({ status: 'loading' })
        const data = await fetchAaplBalanceSheet({ signal: controller.signal })
        if (mountedRef.current) setBalanceState({ status: 'success', data })
      } else {
        setCashFlowState({ status: 'loading' })
        const data = await fetchAaplCashFlow({ signal: controller.signal })
        if (mountedRef.current) setCashFlowState({ status: 'success', data })
      }
    } catch (error) {
      if (
        !mountedRef.current ||
        (error instanceof DOMException && error.name === 'AbortError')
      ) {
        return
      }

      const failure = toFailureState(error)
      if (tab === 'income') setIncomeState(failure)
      else if (tab === 'balance') setBalanceState(failure)
      else setCashFlowState(failure)
    } finally {
      inFlightRef.current.delete(tab)
      if (controllersRef.current[tab] === controller) {
        delete controllersRef.current[tab]
      }
    }
  }, [])

  const reloadQuote = useCallback(async () => {
    quoteControllerRef.current?.abort()
    const controller = new AbortController()
    quoteControllerRef.current = controller
    setQuoteState({ status: 'loading' })

    try {
      const data = await fetchMarketQuote('AAPL', {
        signal: controller.signal,
      })
      if (mountedRef.current) setQuoteState({ status: 'success', data })
    } catch (error) {
      if (
        !mountedRef.current ||
        (error instanceof DOMException && error.name === 'AbortError')
      ) {
        return
      }
      setQuoteState(toQuoteErrorState(error))
    } finally {
      if (quoteControllerRef.current === controller) {
        quoteControllerRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true
    const inFlight = inFlightRef.current
    const controllers = controllersRef.current
    const controller = new AbortController()
    controllers.income = controller
    inFlight.add('income')

    const quoteController = new AbortController()
    quoteControllerRef.current = quoteController

    async function loadInitialIncome() {
      try {
        const data = await fetchAaplIncomeStatement({ signal: controller.signal })
        if (mountedRef.current) setIncomeState({ status: 'success', data })
      } catch (error) {
        if (
          !mountedRef.current ||
          (error instanceof DOMException && error.name === 'AbortError')
        ) {
          return
        }
        setIncomeState(toFailureState(error))
      } finally {
        inFlight.delete('income')
        if (controllers.income === controller) {
          delete controllers.income
        }
      }
    }

    async function loadInitialQuote() {
      try {
        const data = await fetchMarketQuote('AAPL', {
          signal: quoteController.signal,
        })
        if (mountedRef.current) setQuoteState({ status: 'success', data })
      } catch (error) {
        if (
          !mountedRef.current ||
          (error instanceof DOMException && error.name === 'AbortError')
        ) {
          return
        }
        setQuoteState(toQuoteErrorState(error))
      } finally {
        if (quoteControllerRef.current === quoteController) {
          quoteControllerRef.current = null
        }
      }
    }

    void loadInitialIncome()
    void loadInitialQuote()

    return () => {
      mountedRef.current = false
      quoteController.abort()
      quoteControllerRef.current = null
      for (const activeController of Object.values(controllers)) {
        activeController?.abort()
      }
      inFlight.clear()
    }
  }, [])

  function handleSelectTab(tab: PageTabId) {
    setActiveTab(tab)
    if (tab === 'balance' && balanceState.status === 'idle') {
      void loadTab('balance')
    } else if (tab === 'cashFlow' && cashFlowState.status === 'idle') {
      void loadTab('cashFlow')
    } else if (tab === 'dcf') {
      if (incomeState.status === 'idle') void loadTab('income')
      if (balanceState.status === 'idle') void loadTab('balance')
      if (cashFlowState.status === 'idle') void loadTab('cashFlow')
    }
  }

  const companyName =
    incomeState.status === 'success'
      ? incomeState.data.companyName
      : balanceState.status === 'success'
        ? balanceState.data.companyName
        : cashFlowState.status === 'success'
          ? cashFlowState.data.companyName
          : 'Apple Inc.'

  const activeConfig =
    TAB_CONFIG.find((tab) => tab.id === activeTab) ?? TAB_CONFIG[0]

  const activeState =
    activeTab === 'income'
      ? incomeState
      : activeTab === 'balance'
        ? balanceState
        : activeTab === 'cashFlow'
          ? cashFlowState
          : null

  const dcfFailedTab: StatementTabId | null =
    incomeState.status === 'rate-limit' || incomeState.status === 'error'
      ? 'income'
      : balanceState.status === 'rate-limit' || balanceState.status === 'error'
        ? 'balance'
        : cashFlowState.status === 'rate-limit' || cashFlowState.status === 'error'
          ? 'cashFlow'
          : null

  const dcfReady =
    incomeState.status === 'success' &&
    balanceState.status === 'success' &&
    cashFlowState.status === 'success'

  const latestIncomeYear =
    incomeState.status === 'success'
      ? sortRecentYears(incomeState.data.years, 1)[0]
      : undefined
  const quoteNetIncomeUsd = latestIncomeYear?.netIncome.value ?? null
  const quoteDilutedShares =
    latestIncomeYear?.weightedAverageDilutedShares?.value ?? null
  const livePrice =
    quoteState.status === 'success' ? quoteState.data.price : undefined

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-900 sm:py-8">
      <div className="mx-auto max-w-7xl">
        <Link className="text-sm font-medium text-blue-700 hover:text-blue-800 hover:underline" to="/">
          ← Equity Research home
        </Link>

        <section className="mt-6 rounded-xl border border-emerald-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-3xl font-semibold tracking-tight">
                {companyName}
              </h1>
              <p className="mt-2 text-slate-600">
                AAPL · CIK 0000320193 · Form 10-K / 10-K/A annual filings
              </p>
            </div>
            <div className="flex flex-col items-start gap-2 sm:items-end">
              <div className="flex flex-wrap items-center gap-2">
                <WatchlistButton
                  cik="0000320193"
                  companyName={companyName}
                  ticker="AAPL"
                />
                <button
                  aria-expanded={notesOpen}
                  className={`rounded-md border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive ${
                    notesOpen
                      ? 'border-olive bg-olive-soft text-olive'
                      : 'border-rule-strong bg-surface text-ink hover:border-olive hover:text-olive'
                  }`}
                  onClick={() => setNotesOpen((current) => !current)}
                  type="button"
                >
                  Notes
                </button>
              </div>
              <span className="rounded-md bg-emerald-100 px-3 py-1 text-sm font-semibold text-emerald-900">
                SEC EDGAR filing data
              </span>
            </div>
          </div>
          <p className="mt-4 max-w-3xl text-sm text-slate-700">
            This page shows real historical financial statements retrieved from
            the U.S. SEC EDGAR Company Facts API through{' '}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">
              {activeConfig.endpoint}
            </code>
            . Each tab loads on first click and stays cached while you switch
            between statements. It is separate from the fictional sample companies
            used in the rest of the app.
          </p>
        </section>

        <MarketQuoteBanner
          dilutedShares={quoteDilutedShares}
          netIncomeUsd={quoteNetIncomeUsd}
          onRetry={() => void reloadQuote()}
          state={quoteState}
        />

        <section className="mt-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div
            aria-label="Apple SEC EDGAR financial statements"
            className="mb-6 flex flex-wrap gap-2 border-b border-slate-200"
            role="tablist"
          >
            {TAB_CONFIG.map((tab) => {
              const isSelected = tab.id === activeTab
              return (
                <button
                  aria-controls={`sec-panel-${tab.id}`}
                  aria-selected={isSelected}
                  className={`border-b-2 px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 ${
                    isSelected
                      ? 'border-emerald-700 text-emerald-900'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                  id={`sec-tab-${tab.id}`}
                  key={tab.id}
                  onClick={() => handleSelectTab(tab.id)}
                  role="tab"
                  type="button"
                >
                  {tab.label}
                </button>
              )
            })}
          </div>

          <div
            aria-labelledby={`sec-tab-${activeTab}`}
            id={`sec-panel-${activeTab}`}
            role="tabpanel"
            tabIndex={0}
          >
            {activeTab !== 'dcf' && activeTab !== 'filings' && activeState && (
              <>
                {(activeState.status === 'idle' ||
                  activeState.status === 'loading') && (
                  <LoadingSkeleton label={activeConfig.loadingLabel} />
                )}

                {activeState.status === 'rate-limit' && (
                  <RateLimitNotice
                    message={activeState.message}
                    onRetry={() => void loadTab(activeTab)}
                    retryAfterSeconds={activeState.retryAfterSeconds}
                  />
                )}

                {activeState.status === 'error' && (
                  <ErrorNotice
                    endpoint={activeConfig.endpoint}
                    httpStatus={activeState.httpStatus}
                    kind={activeState.kind}
                    message={activeState.message}
                    onRetry={() => void loadTab(activeTab)}
                  />
                )}
              </>
            )}

            {activeTab === 'dcf' && !dcfReady && (() => {
              if (!dcfFailedTab) {
                return <LoadingSkeleton label={activeConfig.loadingLabel} />
              }
              const failedState =
                dcfFailedTab === 'income'
                  ? incomeState
                  : dcfFailedTab === 'balance'
                    ? balanceState
                    : cashFlowState
              const failedEndpoint =
                TAB_CONFIG.find((t) => t.id === dcfFailedTab)?.endpoint ??
                activeConfig.endpoint

              if (failedState.status === 'rate-limit') {
                return (
                  <RateLimitNotice
                    message={failedState.message}
                    onRetry={() => void loadTab(dcfFailedTab)}
                    retryAfterSeconds={failedState.retryAfterSeconds}
                  />
                )
              }
              if (failedState.status === 'error') {
                return (
                  <ErrorNotice
                    endpoint={failedEndpoint}
                    httpStatus={failedState.httpStatus}
                    kind={failedState.kind}
                    message={failedState.message}
                    onRetry={() => void loadTab(dcfFailedTab)}
                  />
                )
              }
              return <LoadingSkeleton label={activeConfig.loadingLabel} />
            })()}

            {activeTab === 'income' && incomeState.status === 'success' && (
              <SecIncomeStatementTable
                data={incomeState.data}
                onUnitChange={setUnit}
                unit={unit}
              />
            )}

            {activeTab === 'balance' && balanceState.status === 'success' && (
              <div className="space-y-6">
                <SecStatementTable
                  onUnitChange={setUnit}
                  statement={mapSecBalanceSheet(balanceState.data, unit)}
                  unit={unit}
                />
                <SecBalanceSheetChart data={balanceState.data} unit={unit} />
              </div>
            )}

            {activeTab === 'cashFlow' && cashFlowState.status === 'success' && (
              <div className="space-y-6">
                <SecStatementTable
                  onUnitChange={setUnit}
                  statement={mapSecCashFlowStatement(cashFlowState.data, unit)}
                  unit={unit}
                />
                <SecCashFlowChart data={cashFlowState.data} unit={unit} />
              </div>
            )}

            {activeTab === 'dcf' && dcfReady && (
              <SecDcfPanel
                balanceSheet={balanceState.data}
                cashFlow={cashFlowState.data}
                incomeStatement={incomeState.data}
                kind="apple"
                livePrice={livePrice}
                ticker="AAPL"
              />
            )}

            {activeTab === 'filings' && (
              <CompanyFilingsTab
                companyName={companyName}
                key="AAPL"
                ticker="AAPL"
              />
            )}
          </div>
        </section>

        <ResearchNotesDrawer
          companyName={companyName}
          onClose={() => setNotesOpen(false)}
          onOpen={() => setNotesOpen(true)}
          open={notesOpen}
          ticker="AAPL"
        />
      </div>
    </main>
  )
}

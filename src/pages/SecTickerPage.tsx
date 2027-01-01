import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import {
  MarketQuoteBanner,
  type MarketQuoteState,
} from '../components/MarketQuoteBanner'
import { CompanyFilingsTab } from '../components/CompanyFilingsTab'
import { ResearchNotesDrawer } from '../components/ResearchNotesDrawer'
import { SecDcfPanel } from '../components/SecDcfPanel'
import { SecIncomeStatementTable } from '../components/SecIncomeStatementTable'
import {
  SecMultiCompanyBalanceSheetChart,
  SecMultiCompanyCashFlowChart,
} from '../components/SecMultiCompanyCharts'
import { SecStatementTable } from '../components/SecStatementTable'
import { WatchlistButton } from '../components/WatchlistButton'
import {
  fetchMarketQuote,
  MarketQuoteFetchError,
} from '../data/marketQuote'
import { sortRecentYears } from '../data/secShared'
import { loadDefaultDisplayUnit } from '../data/userPreferences'
import {
  SecFetchError,
  type SecDisplayUnit,
} from '../data/secIncomeStatement'
import {
  adaptMultiCompanyIncomeStatement,
  fetchSecCompanyBalanceSheet,
  fetchSecCompanyCashFlow,
  fetchSecCompanyIncomeStatement,
  fetchSecCompanyValuationInputs,
  normalizeSecRouteTicker,
} from '../data/secMultiCompany'
import { buildSecTickerDcfDefaults } from '../lib/secTickerDcf'
import {
  mapSecMultiCompanyBalanceSheet,
  mapSecMultiCompanyCashFlow,
} from '../data/secMultiCompanyStatements'
import type {
  SecMultiCompanyBalanceSheetResponse,
  SecMultiCompanyCashFlowResponse,
  SecMultiCompanyIncomeStatementResponse,
  SecMultiCompanyValuationInputsResponse,
} from '../types/secMultiCompany'
import { SecAaplPage } from './SecAaplPage'

type StatementTabId = 'income' | 'balance' | 'cashFlow' | 'dcf'
type PageTabId = StatementTabId | 'filings'

type TickerLoadFailure =
  | {
      ticker: string
      status: 'rate-limit'
      message: string
      retryAfterSeconds: number | null
    }
  | {
      ticker: string
      status: 'error'
      message: string
      kind: 'http' | 'network' | 'invalid-response'
      httpStatus: number | null
    }

type TickerLoadResult<T> =
  | { ticker: string; status: 'loading' }
  | { ticker: string; status: 'success'; data: T }
  | TickerLoadFailure

const TAB_CONFIG: ReadonlyArray<{
  id: PageTabId
  label: string
  endpoint: string
  loadingLabel: string
}> = [
  {
    id: 'income',
    label: 'Income statement',
    endpoint: '/api/sec/:ticker/income-statement',
    loadingLabel: 'income statement',
  },
  {
    id: 'balance',
    label: 'Balance sheet',
    endpoint: '/api/sec/:ticker/balance-sheet',
    loadingLabel: 'balance sheet',
  },
  {
    id: 'cashFlow',
    label: 'Cash flow statement',
    endpoint: '/api/sec/:ticker/cash-flow',
    loadingLabel: 'cash flow statement',
  },
  {
    id: 'dcf',
    label: 'DCF valuation',
    endpoint: '/api/sec/:ticker/valuation-inputs',
    loadingLabel: 'valuation inputs',
  },
  {
    id: 'filings',
    label: 'Filings',
    endpoint: '/api/sec/:ticker/filings',
    loadingLabel: 'SEC filings',
  },
]

function LoadingSkeleton({ ticker, label }: { ticker: string; label: string }) {
  return (
    <div aria-live="polite" className="space-y-4" role="status">
      <p className="text-sm font-medium text-ink-muted">
        Loading SEC EDGAR {label} data for {ticker}…
      </p>
      <div className="animate-pulse space-y-3 rounded-lg border border-rule p-4">
        <div className="h-5 w-1/3 rounded bg-olive-soft" />
        <div className="h-10 w-full rounded bg-surface-subtle" />
        <div className="h-10 w-full rounded bg-surface-subtle" />
        <div className="h-10 w-full rounded bg-surface-subtle" />
      </div>
    </div>
  )
}

function DcfUnavailableNotice({
  data,
}: {
  data: SecMultiCompanyValuationInputsResponse
}) {
  const reason = {
    bank: 'Banks and other banking institutions treat debt and regulatory capital differently from operating companies, so this standard enterprise-value DCF would be misleading.',
    insurer:
      'Insurers’ investment assets, policyholder liabilities, and regulatory capital are not modeled by this standard enterprise-value DCF.',
    reit: 'REITs are usually analyzed with property-focused measures such as FFO/AFFO; this operating-company DCF does not model those cash flows.',
    unknown:
      'The SEC did not provide a usable SIC classification, so this page cannot verify that the standard operating-company DCF is appropriate.',
    eligible: '',
  }[data.industry.dcfEligibility]

  return (
    <section
      className="rounded-lg border border-amber-300 bg-amber-50 p-5 text-amber-950"
      role="status"
    >
      <h2 className="text-lg font-semibold">DCF model unavailable</h2>
      <p className="mt-2 text-sm">{reason}</p>
      <p className="mt-2 text-xs">
        SEC SIC {data.industry.sicCode ?? 'unavailable'}
        {data.industry.sicDescription
          ? ` — ${data.industry.sicDescription}`
          : ''}. Classification source:{' '}
        <a
          className="font-medium underline"
          href={`https://data.sec.gov/submissions/CIK${data.cik}.json`}
          rel="noreferrer"
          target="_blank"
        >
          SEC company submissions
        </a>
        .
      </p>
    </section>
  )
}

function InvalidTickerView({ rawTicker }: { rawTicker: string | undefined }) {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-900 sm:py-8">
      <div className="mx-auto max-w-7xl">
        <Link className="text-sm font-medium text-blue-700 hover:text-blue-800 hover:underline" to="/">
          ← Equity Research home
        </Link>
        <section
          className="mt-6 rounded-xl border border-rose-300 bg-rose-50 p-4 text-rose-950 sm:p-5"
          role="alert"
        >
          <h1 className="text-2xl font-semibold">Invalid ticker</h1>
          <p className="mt-2 text-sm">
            {rawTicker ? (
              <>
                <code className="rounded bg-rose-100 px-1.5 py-0.5">{rawTicker}</code>{' '}
                is not a valid stock ticker format.
              </>
            ) : (
              'No ticker symbol was provided in the URL.'
            )}
          </p>
          <Link
            className="mt-4 inline-block rounded-md bg-rose-900 px-4 py-2 text-sm font-medium text-white hover:bg-rose-800"
            to="/"
          >
            Search SEC companies
          </Link>
        </section>
      </div>
    </main>
  )
}

function toTickerLoadFailure(
  ticker: string,
  error: unknown,
): TickerLoadFailure {
  if (error instanceof SecFetchError && error.kind === 'rate-limit') {
    return {
      ticker,
      status: 'rate-limit',
      message: error.message,
      retryAfterSeconds: error.retryAfterSeconds,
    }
  }

  if (error instanceof SecFetchError) {
    return {
      ticker,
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
    ticker,
    status: 'error',
    message: 'An unexpected error occurred while loading SEC filing data.',
    kind: 'http',
    httpStatus: null,
  }
}

const QUOTE_LOADING_STATE: MarketQuoteState = { status: 'loading' }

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

function DynamicSecCompanyView({ ticker }: { ticker: string }) {
  const [activeTab, setActiveTab] = useState<PageTabId>('income')
  const [unit, setUnit] = useState<SecDisplayUnit>(() =>
    loadDefaultDisplayUnit(),
  )
  const [notesOpen, setNotesOpen] = useState(false)
  const [quoteResult, setQuoteResult] = useState<{
    ticker: string
    state: MarketQuoteState
  }>({ ticker, state: QUOTE_LOADING_STATE })
  const quoteControllerRef = useRef<AbortController | null>(null)
  const [incomeResult, setIncomeResult] =
    useState<TickerLoadResult<SecMultiCompanyIncomeStatementResponse> | null>(
      { ticker, status: 'loading' },
    )
  const [balanceResult, setBalanceResult] =
    useState<TickerLoadResult<SecMultiCompanyBalanceSheetResponse> | null>(null)
  const [cashFlowResult, setCashFlowResult] =
    useState<TickerLoadResult<SecMultiCompanyCashFlowResponse> | null>(null)
  const [valuationInputsResult, setValuationInputsResult] =
    useState<TickerLoadResult<SecMultiCompanyValuationInputsResponse> | null>(
      null,
    )
  const mountedRef = useRef(true)
  const controllersRef = useRef<
    Partial<Record<StatementTabId, AbortController>>
  >({})

  const loadTab = useCallback(
    async (tab: StatementTabId) => {
      if (controllersRef.current[tab]) return

      const controller = new AbortController()
      controllersRef.current[tab] = controller
      const loadingResult: TickerLoadResult<never> = {
        ticker,
        status: 'loading',
      }
      if (tab === 'income') setIncomeResult(loadingResult)
      else if (tab === 'balance') setBalanceResult(loadingResult)
      else if (tab === 'cashFlow') setCashFlowResult(loadingResult)
      else setValuationInputsResult(loadingResult)

      try {
        if (tab === 'income') {
          const data = await fetchSecCompanyIncomeStatement(ticker, {
            signal: controller.signal,
          })
          if (mountedRef.current) {
            setIncomeResult({ ticker, status: 'success', data })
          }
        } else if (tab === 'balance') {
          const data = await fetchSecCompanyBalanceSheet(ticker, {
            signal: controller.signal,
          })
          if (mountedRef.current) {
            setBalanceResult({ ticker, status: 'success', data })
          }
        } else if (tab === 'cashFlow') {
          const data = await fetchSecCompanyCashFlow(ticker, {
            signal: controller.signal,
          })
          if (mountedRef.current) {
            setCashFlowResult({ ticker, status: 'success', data })
          }
        } else {
          const data = await fetchSecCompanyValuationInputs(ticker, {
            signal: controller.signal,
          })
          if (mountedRef.current) {
            setValuationInputsResult({ ticker, status: 'success', data })
          }
        }
      } catch (error) {
        if (
          !mountedRef.current ||
          (error instanceof DOMException && error.name === 'AbortError')
        ) {
          return
        }

        const failure = toTickerLoadFailure(ticker, error)
        if (tab === 'income') setIncomeResult(failure)
        else if (tab === 'balance') setBalanceResult(failure)
        else if (tab === 'cashFlow') setCashFlowResult(failure)
        else setValuationInputsResult(failure)
      } finally {
        if (controllersRef.current[tab] === controller) {
          delete controllersRef.current[tab]
        }
      }
    },
    [ticker],
  )

  const reloadQuote = useCallback(async () => {
    quoteControllerRef.current?.abort()
    const controller = new AbortController()
    quoteControllerRef.current = controller
    setQuoteResult({ ticker, state: QUOTE_LOADING_STATE })

    try {
      const data = await fetchMarketQuote(ticker, {
        signal: controller.signal,
      })
      if (mountedRef.current) {
        setQuoteResult({ ticker, state: { status: 'success', data } })
      }
    } catch (error) {
      if (
        !mountedRef.current ||
        (error instanceof DOMException && error.name === 'AbortError')
      ) {
        return
      }
      setQuoteResult({ ticker, state: toQuoteErrorState(error) })
    } finally {
      if (quoteControllerRef.current === controller) {
        quoteControllerRef.current = null
      }
    }
  }, [ticker])

  useEffect(() => {
    let active = true
    mountedRef.current = true
    const controller = new AbortController()
    controllersRef.current.income = controller

    const valuationController = new AbortController()
    controllersRef.current.dcf = valuationController

    const quoteController = new AbortController()
    quoteControllerRef.current = quoteController

    async function loadInitialIncome() {
      try {
        const data = await fetchSecCompanyIncomeStatement(ticker, {
          signal: controller.signal,
        })
        if (active) setIncomeResult({ ticker, status: 'success', data })
      } catch (error) {
        if (
          !active ||
          (error instanceof DOMException && error.name === 'AbortError')
        ) {
          return
        }
        setIncomeResult(toTickerLoadFailure(ticker, error))
      } finally {
        if (controllersRef.current.income === controller) {
          delete controllersRef.current.income
        }
      }
    }

    async function loadInitialQuote() {
      try {
        const data = await fetchMarketQuote(ticker, {
          signal: quoteController.signal,
        })
        if (active) {
          setQuoteResult({ ticker, state: { status: 'success', data } })
        }
      } catch (error) {
        if (
          !active ||
          (error instanceof DOMException && error.name === 'AbortError')
        ) {
          return
        }
        setQuoteResult({ ticker, state: toQuoteErrorState(error) })
      } finally {
        if (quoteControllerRef.current === quoteController) {
          quoteControllerRef.current = null
        }
      }
    }

    async function loadInitialValuationInputs() {
      try {
        const data = await fetchSecCompanyValuationInputs(ticker, {
          signal: valuationController.signal,
        })
        if (active) {
          setValuationInputsResult({ ticker, status: 'success', data })
        }
      } catch (error) {
        if (
          !active ||
          (error instanceof DOMException && error.name === 'AbortError')
        ) {
          return
        }
        setValuationInputsResult(toTickerLoadFailure(ticker, error))
      } finally {
        if (controllersRef.current.dcf === valuationController) {
          delete controllersRef.current.dcf
        }
      }
    }

    void loadInitialIncome()
    void loadInitialQuote()
    void loadInitialValuationInputs()

    return () => {
      active = false
      mountedRef.current = false
      quoteController.abort()
      quoteControllerRef.current = null
      for (const controller of Object.values(controllersRef.current)) {
        controller?.abort()
      }
      controllersRef.current = {}
    }
  }, [ticker])

  function handleSelectTab(tab: PageTabId) {
    setActiveTab(tab)
    if (tab === 'filings') return
    const result =
      tab === 'income'
        ? incomeResult
        : tab === 'balance'
          ? balanceResult
          : tab === 'cashFlow'
            ? cashFlowResult
            : valuationInputsResult
    if (!result || result.ticker !== ticker) void loadTab(tab)
  }

  const activeConfig =
    TAB_CONFIG.find((tab) => tab.id === activeTab) ?? TAB_CONFIG[0]
  const activeResult =
    activeTab === 'income'
      ? incomeResult
      : activeTab === 'balance'
        ? balanceResult
        : activeTab === 'cashFlow'
          ? cashFlowResult
          : activeTab === 'dcf'
            ? valuationInputsResult
            : null
  const currentResult =
    activeResult?.ticker === ticker ? activeResult : null
  const endpoint = activeConfig.endpoint.replace(
    ':ticker',
    encodeURIComponent(ticker),
  )
  const companyData =
    incomeResult?.ticker === ticker && incomeResult.status === 'success'
      ? incomeResult.data
      : balanceResult?.ticker === ticker && balanceResult.status === 'success'
        ? balanceResult.data
        : cashFlowResult?.ticker === ticker &&
            cashFlowResult.status === 'success'
          ? cashFlowResult.data
          : valuationInputsResult?.ticker === ticker &&
              valuationInputsResult.status === 'success'
            ? valuationInputsResult.data
            : null
  const dcfDefaults = useMemo(() => {
    if (
      valuationInputsResult?.ticker !== ticker ||
      valuationInputsResult.status !== 'success' ||
      valuationInputsResult.data.industry.dcfEligibility !== 'eligible'
    ) {
      return null
    }

    return buildSecTickerDcfDefaults(valuationInputsResult.data)
  }, [ticker, valuationInputsResult])

  const currentQuoteState =
    quoteResult.ticker === ticker ? quoteResult.state : QUOTE_LOADING_STATE
  const latestIncomeYear =
    incomeResult?.ticker === ticker && incomeResult.status === 'success'
      ? sortRecentYears(incomeResult.data.years, 1)[0]
      : undefined
  const quoteNetIncomeUsd = latestIncomeYear?.netIncome.value ?? null
  const quoteDilutedShares =
    valuationInputsResult?.ticker === ticker &&
    valuationInputsResult.status === 'success'
      ? valuationInputsResult.data.dilutedShares.value
      : null
  const livePrice =
    currentQuoteState.status === 'success'
      ? currentQuoteState.data.price
      : undefined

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
                {companyData?.companyName ?? ticker}
              </h1>
              <p className="mt-2 text-slate-600">
                {ticker}
                {companyData ? ` · CIK ${companyData.cik}` : ''} · Form 10-K /
                10-K/A annual statements
              </p>
            </div>
            <div className="flex flex-col items-start gap-2 sm:items-end">
              <div className="flex flex-wrap items-center gap-2">
                {companyData && (
                  <WatchlistButton
                    cik={companyData.cik}
                    companyName={companyData.companyName}
                    ticker={ticker}
                  />
                )}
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
            This page shows annual income statement, balance sheet, and cash
            flow data from SEC EDGAR through{' '}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">
              {endpoint}
            </code>
            . Each statement loads when first selected. Period-end dates appear
            under fiscal years; amounts default to USD millions.
          </p>
        </section>

        <MarketQuoteBanner
          dilutedShares={quoteDilutedShares}
          netIncomeUsd={quoteNetIncomeUsd}
          onRetry={() => void reloadQuote()}
          state={currentQuoteState}
        />

        <section className="mt-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div
            aria-label={`${ticker} SEC EDGAR financial statements`}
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
            {activeTab !== 'filings' && (!currentResult || currentResult.status === 'loading') && (
              <LoadingSkeleton label={activeConfig.loadingLabel} ticker={ticker} />
            )}

            {activeTab !== 'filings' && currentResult?.status === 'rate-limit' && (
              <div
                className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950"
                role="alert"
              >
                <h2 className="text-lg font-semibold">
                  SEC EDGAR rate limit reached
                </h2>
                <p className="mt-2 text-sm">{currentResult.message}</p>
                {currentResult.retryAfterSeconds !== null && (
                  <p className="mt-1 text-sm">
                    Suggested wait time:{' '}
                    <span className="font-semibold">
                      {currentResult.retryAfterSeconds}{' '}
                      {currentResult.retryAfterSeconds === 1
                        ? 'second'
                        : 'seconds'}
                    </span>
                    .
                  </p>
                )}
                <button
                  className="mt-4 rounded-md bg-amber-900 px-4 py-2 text-sm font-medium text-white hover:bg-amber-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-900"
                  onClick={() => void loadTab(activeTab)}
                  type="button"
                >
                  Try again
                </button>
              </div>
            )}

            {activeTab !== 'filings' && currentResult?.status === 'error' && (
              <div
                className="rounded-lg border border-rose-300 bg-rose-50 p-4 text-rose-950"
                role="alert"
              >
                <h2 className="text-lg font-semibold">
                  {currentResult.httpStatus === 400
                    ? 'Invalid ticker symbol'
                    : currentResult.httpStatus === 404
                      ? `Ticker ${ticker} not found`
                      : `Could not load SEC ${activeConfig.loadingLabel} data`}
                </h2>
                <p className="mt-2 text-sm">{currentResult.message}</p>
                {currentResult.httpStatus !== null && (
                  <p className="mt-1 text-xs text-rose-800">
                    HTTP status: {currentResult.httpStatus}
                  </p>
                )}
                {currentResult.kind === 'invalid-response' && (
                  <p className="mt-2 text-xs text-rose-900">
                    Note:{' '}
                    <code className="rounded bg-rose-100 px-1 py-0.5">
                      {endpoint}
                    </code>{' '}
                    is a server endpoint and must be running (for example on
                    Vercel or with{' '}
                    <code className="rounded bg-rose-100 px-1 py-0.5">
                      vercel dev
                    </code>
                    ).
                  </p>
                )}
                <div className="mt-4 flex flex-wrap gap-3">
                  {currentResult.httpStatus === 400 ||
                  currentResult.httpStatus === 404 ? (
                    <Link
                      className="rounded-md bg-rose-900 px-4 py-2 text-sm font-medium text-white hover:bg-rose-800"
                      to="/"
                    >
                      Back to search
                    </Link>
                  ) : (
                    <button
                      className="rounded-md bg-rose-900 px-4 py-2 text-sm font-medium text-white hover:bg-rose-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-900"
                      onClick={() => void loadTab(activeTab)}
                      type="button"
                    >
                      Try again
                    </button>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'income' &&
              incomeResult?.ticker === ticker &&
              incomeResult.status === 'success' && (
                <SecIncomeStatementTable
                  data={adaptMultiCompanyIncomeStatement(incomeResult.data)}
                  onUnitChange={setUnit}
                  unit={unit}
                />
              )}

            {activeTab === 'balance' &&
              balanceResult?.ticker === ticker &&
              balanceResult.status === 'success' && (
                <div className="space-y-6">
                  <SecStatementTable
                    missingValueLabel="N/A"
                    onUnitChange={setUnit}
                    statement={mapSecMultiCompanyBalanceSheet(
                      balanceResult.data,
                      unit,
                    )}
                    unit={unit}
                  />
                  <SecMultiCompanyBalanceSheetChart
                    data={balanceResult.data}
                    unit={unit}
                  />
                </div>
              )}

            {activeTab === 'cashFlow' &&
              cashFlowResult?.ticker === ticker &&
              cashFlowResult.status === 'success' && (
                <div className="space-y-6">
                  <SecStatementTable
                    missingValueLabel="N/A"
                    onUnitChange={setUnit}
                    statement={mapSecMultiCompanyCashFlow(
                      cashFlowResult.data,
                      unit,
                    )}
                    unit={unit}
                  />
                  <SecMultiCompanyCashFlowChart
                    data={cashFlowResult.data}
                    unit={unit}
                  />
                </div>
              )}

            {activeTab === 'dcf' &&
              valuationInputsResult?.ticker === ticker &&
              valuationInputsResult.status === 'success' &&
              (valuationInputsResult.data.industry.dcfEligibility ===
              'eligible' ? (
                <div className="space-y-4">
                  <p className="text-xs text-slate-600">
                    DCF eligibility is based on SEC SIC{' '}
                    {valuationInputsResult.data.industry.sicCode}
                    {valuationInputsResult.data.industry.sicDescription
                      ? ` — ${valuationInputsResult.data.industry.sicDescription}`
                      : ''}
                    {' · '}
                    <a
                      className="font-medium text-emerald-800 underline"
                      href={`https://data.sec.gov/submissions/CIK${valuationInputsResult.data.cik}.json`}
                      rel="noreferrer"
                      target="_blank"
                    >
                      SEC company submissions
                    </a>
                    .
                  </p>
                  {dcfDefaults && (
                    <SecDcfPanel
                      defaults={dcfDefaults}
                      key={ticker}
                      kind="dynamic"
                      livePrice={livePrice}
                      ticker={ticker}
                    />
                  )}
                </div>
              ) : (
                <DcfUnavailableNotice data={valuationInputsResult.data} />
              ))}

            {activeTab === 'filings' && (
              <CompanyFilingsTab
                companyName={companyData?.companyName}
                key={ticker}
                ticker={ticker}
              />
            )}
          </div>
        </section>

        <ResearchNotesDrawer
          companyName={companyData?.companyName}
          onClose={() => setNotesOpen(false)}
          onOpen={() => setNotesOpen(true)}
          open={notesOpen}
          ticker={ticker}
        />
      </div>
    </main>
  )
}

export function SecTickerPage() {
  const { ticker: rawTicker } = useParams()
  const normalized = normalizeSecRouteTicker(rawTicker)

  if (!normalized) {
    return <InvalidTickerView rawTicker={rawTicker} />
  }

  if (normalized === 'AAPL') {
    return <SecAaplPage />
  }

  return <DynamicSecCompanyView key={normalized} ticker={normalized} />
}

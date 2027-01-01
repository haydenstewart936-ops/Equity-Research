import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { SecIncomeStatementTable } from '../components/SecIncomeStatementTable'
import {
  SecFetchError,
  type SecDisplayUnit,
} from '../data/secIncomeStatement'
import {
  adaptMultiCompanyIncomeStatement,
  fetchSecCompanyIncomeStatement,
  normalizeSecRouteTicker,
} from '../data/secMultiCompany'
import type { SecMultiCompanyIncomeStatementResponse } from '../types/secMultiCompany'
import { SecAaplPage } from './SecAaplPage'

type TickerLoadResult =
  | {
      ticker: string
      status: 'success'
      data: SecMultiCompanyIncomeStatementResponse
    }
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

function LoadingSkeleton({ ticker }: { ticker: string }) {
  return (
    <div aria-live="polite" className="space-y-4" role="status">
      <p className="text-sm font-medium text-slate-700">
        Loading SEC EDGAR income statement data for {ticker}…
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

function InvalidTickerView({ rawTicker }: { rawTicker: string | undefined }) {
  return (
    <main className="min-h-screen bg-slate-50 px-6 py-8 text-slate-900 sm:py-12">
      <div className="mx-auto max-w-6xl">
        <Link className="text-sm font-medium text-blue-700 hover:underline" to="/">
          ← Equity Research home
        </Link>
        <section
          className="mt-6 rounded-xl border border-rose-300 bg-rose-50 p-6 text-rose-950"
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

function DynamicSecCompanyView({ ticker }: { ticker: string }) {
  const [unit, setUnit] = useState<SecDisplayUnit>('billions')
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<TickerLoadResult | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    async function load() {
      try {
        const data = await fetchSecCompanyIncomeStatement(ticker, {
          signal: controller.signal,
        })
        if (active) setResult({ ticker, status: 'success', data })
      } catch (error) {
        if (
          !active ||
          (error instanceof DOMException && error.name === 'AbortError')
        ) {
          return
        }

        if (error instanceof SecFetchError && error.kind === 'rate-limit') {
          setResult({
            ticker,
            status: 'rate-limit',
            message: error.message,
            retryAfterSeconds: error.retryAfterSeconds,
          })
          return
        }

        if (error instanceof SecFetchError) {
          setResult({
            ticker,
            status: 'error',
            message: error.message,
            kind:
              error.kind === 'network' || error.kind === 'invalid-response'
                ? error.kind
                : 'http',
            httpStatus: error.status,
          })
          return
        }

        setResult({
          ticker,
          status: 'error',
          message: 'An unexpected error occurred while loading SEC filing data.',
          kind: 'http',
          httpStatus: null,
        })
      }
    }

    void load()

    return () => {
      active = false
      controller.abort()
    }
  }, [ticker, attempt])

  const activeResult = result?.ticker === ticker ? result : null
  const endpoint = `/api/sec/${encodeURIComponent(ticker)}/income-statement`

  const companyName =
    activeResult?.status === 'success' ? activeResult.data.companyName : ticker
  const cikText =
    activeResult?.status === 'success'
      ? ` · CIK ${activeResult.data.cik}`
      : ''

  return (
    <main className="min-h-screen bg-slate-50 px-6 py-8 text-slate-900 sm:py-12">
      <div className="mx-auto max-w-6xl">
        <Link className="text-sm font-medium text-blue-700 hover:underline" to="/">
          ← Equity Research home
        </Link>

        <section className="mt-6 rounded-xl border border-emerald-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-3xl font-semibold tracking-tight">
                {companyName}
              </h1>
              <p className="mt-2 text-slate-600">
                {ticker}
                {cikText} · Form 10-K / 10-K/A annual income statement
              </p>
            </div>
            <span className="rounded-full bg-emerald-100 px-3 py-1 text-sm font-semibold text-emerald-900">
              SEC EDGAR filing data
            </span>
          </div>
          <p className="mt-4 max-w-3xl text-sm text-slate-700">
            This page shows real historical income statement data retrieved from
            the U.S. SEC EDGAR Company Facts API through{' '}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">
              {endpoint}
            </code>
            . Each fiscal year header lists its exact period-end date.
          </p>
        </section>

        <section className="mt-8 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          {!activeResult && <LoadingSkeleton ticker={ticker} />}

          {activeResult?.status === 'rate-limit' && (
            <div
              className="rounded-lg border border-amber-300 bg-amber-50 p-5 text-amber-950"
              role="alert"
            >
              <h2 className="text-lg font-semibold">
                SEC EDGAR rate limit reached
              </h2>
              <p className="mt-2 text-sm">{activeResult.message}</p>
              {activeResult.retryAfterSeconds !== null && (
                <p className="mt-1 text-sm">
                  Suggested wait time:{' '}
                  <span className="font-semibold">
                    {activeResult.retryAfterSeconds}{' '}
                    {activeResult.retryAfterSeconds === 1
                      ? 'second'
                      : 'seconds'}
                  </span>
                  .
                </p>
              )}
              <button
                className="mt-4 rounded-md bg-amber-900 px-4 py-2 text-sm font-medium text-white hover:bg-amber-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-900"
                onClick={() => {
                  setResult(null)
                  setAttempt((current) => current + 1)
                }}
                type="button"
              >
                Try again
              </button>
            </div>
          )}

          {activeResult?.status === 'error' && (
            <div
              className="rounded-lg border border-rose-300 bg-rose-50 p-5 text-rose-950"
              role="alert"
            >
              <h2 className="text-lg font-semibold">
                {activeResult.httpStatus === 400
                  ? 'Invalid ticker symbol'
                  : activeResult.httpStatus === 404
                    ? `Ticker ${ticker} not found`
                    : 'Could not load SEC filing data'}
              </h2>
              <p className="mt-2 text-sm">{activeResult.message}</p>
              {activeResult.httpStatus !== null && (
                <p className="mt-1 text-xs text-rose-800">
                  HTTP status: {activeResult.httpStatus}
                </p>
              )}
              {activeResult.kind === 'invalid-response' && (
                <p className="mt-2 text-xs text-rose-900">
                  Note:{' '}
                  <code className="rounded bg-rose-100 px-1 py-0.5">
                    {endpoint}
                  </code>{' '}
                  is a server endpoint and must be running (for example on Vercel
                  or with{' '}
                  <code className="rounded bg-rose-100 px-1 py-0.5">
                    vercel dev
                  </code>
                  ).
                </p>
              )}
              <div className="mt-4 flex flex-wrap gap-3">
                {activeResult.httpStatus === 400 ||
                activeResult.httpStatus === 404 ? (
                  <Link
                    className="rounded-md bg-rose-900 px-4 py-2 text-sm font-medium text-white hover:bg-rose-800"
                    to="/"
                  >
                    Back to search
                  </Link>
                ) : (
                  <button
                    className="rounded-md bg-rose-900 px-4 py-2 text-sm font-medium text-white hover:bg-rose-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-900"
                    onClick={() => {
                      setResult(null)
                      setAttempt((current) => current + 1)
                    }}
                    type="button"
                  >
                    Try again
                  </button>
                )}
              </div>
            </div>
          )}

          {activeResult?.status === 'success' && (
            <SecIncomeStatementTable
              data={adaptMultiCompanyIncomeStatement(activeResult.data)}
              onUnitChange={setUnit}
              unit={unit}
            />
          )}
        </section>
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

  return <DynamicSecCompanyView ticker={normalized} />
}

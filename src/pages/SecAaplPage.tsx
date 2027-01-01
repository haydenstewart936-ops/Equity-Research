import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { SecIncomeStatementTable } from '../components/SecIncomeStatementTable'
import {
  fetchAaplIncomeStatement,
  SecFetchError,
} from '../data/secIncomeStatement'
import type { SecAaplIncomeStatementResponse } from '../types/sec'

type LoadState =
  | { status: 'loading' }
  | { status: 'success'; data: SecAaplIncomeStatementResponse }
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

function LoadingSkeleton() {
  return (
    <div aria-live="polite" className="space-y-4" role="status">
      <p className="text-sm font-medium text-slate-700">
        Loading Apple SEC EDGAR income statement data…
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

export function SecAaplPage() {
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    async function load() {
      setState({ status: 'loading' })

      try {
        const data = await fetchAaplIncomeStatement({
          signal: controller.signal,
        })
        if (active) setState({ status: 'success', data })
      } catch (error) {
        if (
          !active ||
          (error instanceof DOMException && error.name === 'AbortError')
        ) {
          return
        }

        if (error instanceof SecFetchError && error.kind === 'rate-limit') {
          setState({
            status: 'rate-limit',
            message: error.message,
            retryAfterSeconds: error.retryAfterSeconds,
          })
          return
        }

        if (error instanceof SecFetchError) {
          setState({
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

        setState({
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
  }, [attempt])

  const companyName =
    state.status === 'success' ? state.data.companyName : 'Apple Inc.'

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
                AAPL · CIK 0000320193 · Form 10-K / 10-K/A annual filings
              </p>
            </div>
            <span className="rounded-full bg-emerald-100 px-3 py-1 text-sm font-semibold text-emerald-900">
              SEC EDGAR filing data
            </span>
          </div>
          <p className="mt-4 max-w-3xl text-sm text-slate-700">
            This page shows real historical income statement figures retrieved from
            the U.S. SEC EDGAR Company Facts API through{' '}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">
              /api/aapl/income-statement
            </code>
            . It is separate from the fictional sample companies used in the rest
            of the app.
          </p>
        </section>

        <section className="mt-8 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          {state.status === 'loading' && <LoadingSkeleton />}

          {state.status === 'rate-limit' && (
            <div
              className="rounded-lg border border-amber-300 bg-amber-50 p-5 text-amber-950"
              role="alert"
            >
              <h2 className="text-lg font-semibold">
                SEC EDGAR rate limit reached
              </h2>
              <p className="mt-2 text-sm">{state.message}</p>
              {state.retryAfterSeconds !== null && (
                <p className="mt-1 text-sm">
                  Suggested wait time:{' '}
                  <span className="font-semibold">
                    {state.retryAfterSeconds}{' '}
                    {state.retryAfterSeconds === 1 ? 'second' : 'seconds'}
                  </span>
                  .
                </p>
              )}
              <button
                className="mt-4 rounded-md bg-amber-900 px-4 py-2 text-sm font-medium text-white hover:bg-amber-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-900"
                onClick={() => setAttempt((current) => current + 1)}
                type="button"
              >
                Try again
              </button>
            </div>
          )}

          {state.status === 'error' && (
            <div
              className="rounded-lg border border-rose-300 bg-rose-50 p-5 text-rose-950"
              role="alert"
            >
              <h2 className="text-lg font-semibold">
                Could not load SEC filing data
              </h2>
              <p className="mt-2 text-sm">{state.message}</p>
              {state.httpStatus !== null && (
                <p className="mt-1 text-xs text-rose-800">
                  HTTP status: {state.httpStatus}
                </p>
              )}
              {state.kind === 'invalid-response' && (
                <p className="mt-2 text-xs text-rose-900">
                  Note: <code className="rounded bg-rose-100 px-1 py-0.5">/api/aapl/income-statement</code>{' '}
                  is a server endpoint and must be running (for example on Vercel
                  or with <code className="rounded bg-rose-100 px-1 py-0.5">vercel dev</code>).
                </p>
              )}
              <button
                className="mt-4 rounded-md bg-rose-900 px-4 py-2 text-sm font-medium text-white hover:bg-rose-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-900"
                onClick={() => setAttempt((current) => current + 1)}
                type="button"
              >
                Try again
              </button>
            </div>
          )}

          {state.status === 'success' && (
            <SecIncomeStatementTable data={state.data} />
          )}
        </section>
      </div>
    </main>
  )
}

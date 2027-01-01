import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  fetchCompanyFilings,
  splitRecentFilings,
} from '../data/secFilings'
import { SecFetchError } from '../data/secIncomeStatement'
import {
  InsiderFilingsPanel,
  RecentFilingsTable,
  type RecentFilingsFeedState,
} from './RecentFilingsFeed'

interface CompanyFilingsTabProps {
  ticker: string
  companyName?: string
}

const DEFAULT_COMPANY_FILINGS_LIMIT = 50
const LOADING_STATE: RecentFilingsFeedState = { status: 'loading' }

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
        : 'Unable to load SEC filings right now.',
    httpStatus: error instanceof SecFetchError ? error.status : null,
  }
}

export function CompanyFilingsTab({
  ticker,
  companyName,
}: CompanyFilingsTabProps) {
  const [result, setResult] = useState<{
    ticker: string
    state: RecentFilingsFeedState
  }>({ ticker, state: { status: 'loading' } })

  const mountedRef = useRef(true)
  const controllerRef = useRef<AbortController | null>(null)

  const reload = useCallback(async () => {
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller

    setResult({ ticker, state: { status: 'loading' } })
    try {
      const response = await fetchCompanyFilings(ticker, {
        signal: controller.signal,
        limit: DEFAULT_COMPANY_FILINGS_LIMIT,
      })
      if (mountedRef.current) {
        setResult({
          ticker,
          state: { status: 'success', filings: response.filings },
        })
      }
    } catch (error) {
      if (
        !mountedRef.current ||
        (error instanceof DOMException && error.name === 'AbortError')
      ) {
        return
      }
      setResult({ ticker, state: toFilingsErrorState(error) })
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null
      }
    }
  }, [ticker])

  useEffect(() => {
    mountedRef.current = true
    const controller = new AbortController()
    controllerRef.current = controller

    async function loadInitial() {
      try {
        const response = await fetchCompanyFilings(ticker, {
          signal: controller.signal,
          limit: DEFAULT_COMPANY_FILINGS_LIMIT,
        })
        if (mountedRef.current) {
          setResult({
            ticker,
            state: { status: 'success', filings: response.filings },
          })
        }
      } catch (error) {
        if (
          !mountedRef.current ||
          (error instanceof DOMException && error.name === 'AbortError')
        ) {
          return
        }
        setResult({ ticker, state: toFilingsErrorState(error) })
      } finally {
        if (controllerRef.current === controller) {
          controllerRef.current = null
        }
      }
    }

    void loadInitial()

    return () => {
      mountedRef.current = false
      controller.abort()
      if (controllerRef.current === controller) {
        controllerRef.current = null
      }
    }
  }, [ticker])

  const state: RecentFilingsFeedState =
    result.ticker === ticker ? result.state : LOADING_STATE

  const { corporateFilings, insiderFilings } = useMemo(
    () =>
      state.status === 'success'
        ? splitRecentFilings(state.filings)
        : { corporateFilings: [], insiderFilings: [] },
    [state],
  )

  const displayName = companyName ?? ticker
  const unavailableMessage =
    'Financial statements and DCF tabs on this page still work normally.'

  return (
    <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
      <div className="lg:col-span-8">
        <RecentFilingsTable
          emptyMessage={`No Form 8-K, 10-Q, or 10-K filings were returned for ${ticker}.`}
          filings={corporateFilings}
          onRetry={() => void reload()}
          state={state}
          subtitle={`Recent Form 8-K, 10-Q, and 10-K filings for ${displayName} directly from sec.gov`}
          title={`${ticker} SEC filings`}
          unavailableMessage={unavailableMessage}
        />
      </div>
      <div className="lg:col-span-4">
        <InsiderFilingsPanel
          emptyMessage={`No Form 4 disclosures were returned for ${ticker}.`}
          filings={insiderFilings}
          onRetry={() => void reload()}
          state={state}
          unavailableMessage={unavailableMessage}
        />
      </div>
    </div>
  )
}

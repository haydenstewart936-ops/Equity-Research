import { Link, useSearchParams } from 'react-router'
import { SecCompanyCompare } from '../components/SecCompanyCompare'
import {
  DEFAULT_SEC_COMPARE_TICKERS,
  formatCompareTickersParam,
  parseCompareTickersParam,
} from '../data/secCompare'

export function ComparePage() {
  const [searchParams, setSearchParams] = useSearchParams()

  const parsedTickers = parseCompareTickersParam(searchParams.get('tickers'))
  const activeSecTickers =
    parsedTickers.length > 0 ? parsedTickers : [...DEFAULT_SEC_COMPARE_TICKERS]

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
    <main className="min-h-screen bg-canvas px-4 py-6 text-ink sm:py-8">
      <div className="mx-auto max-w-7xl space-y-5">
        <Link
          className="text-sm font-medium text-olive hover:text-olive-hover hover:underline"
          to="/"
        >
          ← Equity Research home
        </Link>

        <section className="rounded-lg border border-olive-border bg-surface p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                Compare public companies
              </h1>
              <p className="mt-1.5 max-w-3xl text-sm text-ink-muted">
                Compare 2–4 U.S. public companies side by side using their latest
                annual Form 10-K filings from SEC EDGAR. Each column displays its
                exact fiscal period-end date.
              </p>
            </div>
            <span className="rounded-md border border-olive-border bg-olive-soft px-2.5 py-1 text-xs font-semibold text-olive">
              SEC EDGAR filing data
            </span>
          </div>
        </section>

        <section className="rounded-lg border border-rule bg-surface p-4 shadow-sm sm:p-5">
          <SecCompanyCompare
            onTickersChange={handleSecTickersChange}
            tickers={activeSecTickers}
          />
        </section>
      </div>
    </main>
  )
}

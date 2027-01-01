import {
  calculateMarketCap,
  calculateTrailingPe,
  formatMarketCap,
  formatQuoteAsOf,
  formatQuoteChange,
  formatQuotePrice,
  formatTrailingPe,
  type MarketQuoteErrorKind,
} from '../data/marketQuote'
import type { MarketQuoteResponse } from '../types/marketQuote'

export type MarketQuoteState =
  | { status: 'loading' }
  | { status: 'success'; data: MarketQuoteResponse }
  | {
      status: 'error'
      kind: MarketQuoteErrorKind
      message: string
      retryAfterSeconds: number | null
    }

interface MarketQuoteBannerProps {
  state: MarketQuoteState
  netIncomeUsd: number | null
  dilutedShares: number | null
  onRetry: () => void
}

export function MarketQuoteBanner({
  state,
  netIncomeUsd,
  dilutedShares,
  onRetry,
}: MarketQuoteBannerProps) {
  if (state.status === 'loading') {
    return (
      <section
        aria-label="Live market quote"
        className="mt-4 rounded-lg border border-rule bg-surface px-4 py-3 shadow-sm"
        role="status"
      >
        <p className="text-xs text-ink-muted">Loading live market quote…</p>
      </section>
    )
  }

  if (state.status === 'error') {
    if (state.kind === 'unconfigured') {
      return (
        <section
          aria-label="Live market quote"
          className="mt-4 rounded-lg border border-rule bg-surface-subtle px-4 py-2.5 text-xs text-ink-muted"
          role="status"
        >
          Live price unavailable — FINNHUB_API_KEY not configured on server.
        </section>
      )
    }

    return (
      <section
        aria-label="Live market quote"
        className={`mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-2.5 text-xs ${
          state.kind === 'rate-limit'
            ? 'border-ochre-border bg-ochre-soft text-ochre'
            : 'border-rule bg-surface-subtle text-ink-muted'
        }`}
        role="status"
      >
        <span>
          {state.message}
          {state.kind === 'rate-limit' && state.retryAfterSeconds !== null
            ? ` Try again in about ${state.retryAfterSeconds}s.`
            : ''}
        </span>
        {state.kind !== 'not-found' && (
          <button
            className="rounded-md border border-rule-strong bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:border-olive hover:text-olive"
            onClick={onRetry}
            type="button"
          >
            Retry
          </button>
        )}
      </section>
    )
  }

  const quote = state.data
  const marketCap = calculateMarketCap(quote.price, dilutedShares)
  const trailingPe = calculateTrailingPe(marketCap, netIncomeUsd)
  const changeClass =
    quote.change === null || quote.change === 0
      ? 'text-ink-muted'
      : quote.change > 0
        ? 'text-olive'
        : 'text-brick'

  return (
    <section
      aria-label="Live market quote"
      className="mt-4 rounded-lg border border-rule bg-surface px-4 py-3 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <dl className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wide text-ink-subtle">
              Price
            </dt>
            <dd className="text-lg font-semibold tabular-nums text-ink">
              {formatQuotePrice(quote.price)}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wide text-ink-subtle">
              Daily change
            </dt>
            <dd className={`text-sm font-semibold tabular-nums ${changeClass}`}>
              {formatQuoteChange(quote.change, quote.changePercent)}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wide text-ink-subtle">
              Market cap
            </dt>
            <dd
              className={`text-sm tabular-nums ${
                marketCap === null
                  ? 'italic text-ink-muted'
                  : 'font-semibold text-ink'
              }`}
            >
              {formatMarketCap(marketCap)}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wide text-ink-subtle">
              Trailing P/E
            </dt>
            <dd
              className={`text-sm tabular-nums ${
                trailingPe.status !== 'ok'
                  ? 'italic text-ink-muted'
                  : 'font-semibold text-ink'
              }`}
            >
              {formatTrailingPe(trailingPe)}
            </dd>
          </div>
        </dl>

        <span className="shrink-0 rounded-md border border-rule bg-canvas px-2.5 py-1 text-[11px] font-medium text-ink-muted">
          Finnhub quote · As of{' '}
          <time dateTime={quote.asOf}>{formatQuoteAsOf(quote.asOf)}</time>
        </span>
      </div>
    </section>
  )
}

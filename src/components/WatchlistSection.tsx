import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import {
  loadSavedResearch,
  savedResearchErrorMessage,
  toggleWatchlistTicker,
  type WatchlistItem,
} from '../data/savedResearch'

export function WatchlistSection() {
  const [items, setItems] = useState<WatchlistItem[]>([])
  const [pending, setPending] = useState(true)
  const [removingTicker, setRemovingTicker] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    void loadSavedResearch().then((result) => {
      if (!active) return
      if (result.ok) {
        setItems(result.value.watchlist)
      } else {
        setMessage(savedResearchErrorMessage(result.error))
      }
      setPending(false)
    })

    return () => {
      active = false
    }
  }, [])

  async function handleRemove(item: WatchlistItem) {
    setRemovingTicker(item.ticker)
    setMessage(null)
    const result = await toggleWatchlistTicker({
      ticker: item.ticker,
      companyName: item.companyName,
      cik: item.cik,
    })
    if (result.ok && !result.value) {
      setItems((current) =>
        current.filter((savedItem) => savedItem.ticker !== item.ticker),
      )
    } else if (!result.ok) {
      setMessage(savedResearchErrorMessage(result.error))
    }
    setRemovingTicker(null)
  }

  return (
    <section
      aria-labelledby="watchlist-heading"
      className="rounded-lg border border-rule bg-surface p-4 shadow-sm"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-serif text-lg font-semibold text-ink" id="watchlist-heading">
          Watchlist
        </h2>
        <p className="text-xs text-ink-subtle">Stored locally</p>
      </div>

      {message && (
        <p className="mt-3 text-xs text-brick" role="alert">
          {message}
        </p>
      )}

      {pending ? (
        <p className="mt-3 text-xs text-ink-muted" role="status">
          Loading watchlist...
        </p>
      ) : message ? null : items.length === 0 ? (
        <p className="mt-3 rounded-md border border-dashed border-rule-strong bg-surface-subtle px-3 py-4 text-xs text-ink-muted">
          No companies saved yet. Open any company and click Save to watchlist.
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {items.map((item) => (
            <li
              className="rounded-md border border-rule bg-canvas/50 px-3 py-2"
              key={item.ticker}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <Link
                      className="shrink-0 text-sm font-semibold text-olive hover:text-olive-hover hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive"
                      to={`/sec/${encodeURIComponent(item.ticker)}`}
                    >
                      {item.ticker}
                    </Link>
                    <span className="truncate text-xs text-ink">
                      {item.companyName}
                    </span>
                  </div>
                  {item.cik && (
                    <p className="mt-0.5 text-[11px] tabular-nums text-ink-subtle">
                      CIK {item.cik}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Link
                    aria-label={`Open ${item.ticker}`}
                    className="rounded-md border border-rule-strong bg-surface px-2 py-1 text-[11px] font-medium text-ink transition-colors hover:border-olive hover:text-olive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive"
                    to={`/sec/${encodeURIComponent(item.ticker)}`}
                  >
                    Open
                  </Link>
                  <button
                    aria-label={`Remove ${item.ticker} from watchlist`}
                    className="rounded-md px-2 py-1 text-[11px] font-medium text-ink-muted hover:bg-brick-soft hover:text-brick focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={removingTicker !== null}
                    onClick={() => void handleRemove(item)}
                    type="button"
                  >
                    Remove
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

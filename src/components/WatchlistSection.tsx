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
      className="rounded-lg border border-rule bg-surface p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-serif text-lg font-semibold text-ink" id="watchlist-heading">
          Watchlist
        </h2>
        <p className="text-xs text-ink-muted">Stored locally in this browser</p>
      </div>

      {message && (
        <p className="mt-3 text-sm text-brick" role="alert">
          {message}
        </p>
      )}

      {pending ? (
        <p className="mt-3 text-sm text-ink-muted" role="status">
          Loading watchlist...
        </p>
      ) : message ? null : items.length === 0 ? (
        <p className="mt-3 rounded-md border border-dashed border-rule-strong bg-surface-subtle px-3 py-4 text-sm text-ink-muted">
          No companies saved yet. Add a company to keep it close at hand.
        </p>
      ) : (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <li
              className="flex min-w-0 items-center justify-between gap-2 rounded-md border border-rule px-3 py-2"
              key={item.ticker}
            >
              <Link
                className="min-w-0 flex-1 text-sm hover:text-olive-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive"
                to={`/sec/${encodeURIComponent(item.ticker)}`}
              >
                <span className="block truncate font-medium text-ink">
                  {item.companyName}
                </span>
                <span className="mt-0.5 block text-xs font-semibold text-olive">
                  {item.ticker}
                </span>
              </Link>
              <button
                aria-label={`Remove ${item.ticker} from watchlist`}
                className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-ink-muted hover:bg-brick-soft hover:text-brick focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive disabled:cursor-not-allowed disabled:opacity-50"
                disabled={removingTicker !== null}
                onClick={() => void handleRemove(item)}
                type="button"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

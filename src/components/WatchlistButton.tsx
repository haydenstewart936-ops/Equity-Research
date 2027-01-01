import { useEffect, useState } from 'react'
import {
  isInWatchlist,
  savedResearchErrorMessage,
  toggleWatchlistTicker,
} from '../data/savedResearch'

interface WatchlistButtonProps {
  ticker: string
  companyName: string
  cik?: string
}

export function WatchlistButton({
  ticker,
  companyName,
  cik,
}: WatchlistButtonProps) {
  const [saved, setSaved] = useState(false)
  const [loadedTicker, setLoadedTicker] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const pending = saving || loadedTicker !== ticker

  useEffect(() => {
    let active = true

    void isInWatchlist(ticker).then((result) => {
      if (!active) return
      if (result.ok) {
        setSaved(result.value)
        setMessage(null)
      } else {
        setMessage(savedResearchErrorMessage(result.error))
      }
      setLoadedTicker(ticker)
    })

    return () => {
      active = false
    }
  }, [ticker])

  async function handleToggle() {
    setSaving(true)
    setMessage(null)
    const result = await toggleWatchlistTicker({ ticker, companyName, cik })
    if (result.ok) {
      setSaved(result.value)
    } else {
      setMessage(savedResearchErrorMessage(result.error))
    }
    setSaving(false)
  }

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <button
        aria-label={saved ? `Remove ${ticker} from watchlist` : `Save ${ticker} to watchlist`}
        aria-pressed={saved}
        className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive disabled:cursor-not-allowed disabled:opacity-60 ${
          saved
            ? 'border-olive bg-olive text-white hover:bg-olive-hover'
            : 'border-olive-border bg-olive-soft text-olive hover:border-olive hover:bg-olive hover:text-white'
        }`}
        disabled={pending}
        onClick={() => void handleToggle()}
        type="button"
      >
        <svg
          aria-hidden="true"
          className="h-3.5 w-3.5"
          fill={saved ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.8"
          viewBox="0 0 24 24"
        >
          <path d="M6 4.75A1.75 1.75 0 0 1 7.75 3h8.5A1.75 1.75 0 0 1 18 4.75V21l-6-3.5L6 21z" />
        </svg>
        {saved ? 'Saved' : 'Save to watchlist'}
      </button>
      {message && (
        <span className="text-xs text-brick" role="alert">
          {message}
        </span>
      )}
    </div>
  )
}

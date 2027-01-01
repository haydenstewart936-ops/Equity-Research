import { useState, type FormEvent } from 'react'
import { Link, NavLink, useNavigate } from 'react-router'
import { normalizeSecRouteTicker } from '../data/secMultiCompany'

const NAV_LINKS = [
  { to: '/', label: 'Home', end: true },
  { to: '/compare', label: 'Compare', end: false },
  { to: '/settings', label: 'Settings', end: false },
] as const

export function SiteHeader() {
  const [tickerInput, setTickerInput] = useState('')
  const [error, setError] = useState<string | null>(null)
  const navigate = useNavigate()

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = tickerInput.trim()
    if (!trimmed) return

    const normalized = normalizeSecRouteTicker(trimmed)
    if (!normalized) {
      setError('Invalid ticker')
      return
    }

    setError(null)
    setTickerInput('')
    navigate(`/sec/${encodeURIComponent(normalized)}`)
  }

  return (
    <header className="sticky top-0 z-20 border-b border-rule bg-surface/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
          <Link
            className="inline-flex items-center gap-2 font-serif text-lg font-semibold tracking-tight text-ink hover:text-olive"
            to="/"
          >
            <span
              aria-hidden="true"
              className="inline-block h-2.5 w-2.5 rounded-sm bg-olive"
            />
            Equity Research
          </Link>

          <nav aria-label="Primary navigation" className="flex items-center gap-4">
            {NAV_LINKS.map((item) => (
              <NavLink
                className={({ isActive }) =>
                  `text-sm transition-colors ${
                    isActive
                      ? 'font-semibold text-olive'
                      : 'font-medium text-ink-muted hover:text-ink'
                  }`
                }
                end={item.end}
                key={item.to}
                to={item.to}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>

        <form
          aria-label="Quick ticker jump"
          className="flex items-center gap-1.5"
          onSubmit={handleSubmit}
        >
          <label className="sr-only" htmlFor="header-ticker-jump">
            Jump to ticker symbol
          </label>
          <div className="relative">
            <input
              aria-invalid={Boolean(error)}
              className={`w-36 rounded-md border bg-surface px-2.5 py-1 text-xs text-ink outline-none placeholder:text-ink-subtle focus:ring-2 sm:w-44 ${
                error
                  ? 'border-brick focus:border-brick focus:ring-brick-soft'
                  : 'border-rule-strong focus:border-olive focus:ring-olive-soft'
              }`}
              id="header-ticker-jump"
              onChange={(event) => {
                setTickerInput(event.target.value)
                if (error) setError(null)
              }}
              placeholder="Search or jump…"
              type="search"
              value={tickerInput}
            />
            {error && (
              <span
                className="absolute right-0 top-full mt-1 rounded-md border border-brick-border bg-brick-soft px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-brick"
                role="alert"
              >
                {error}
              </span>
            )}
          </div>
          <button
            className="rounded-md border border-olive-border bg-olive-soft px-2.5 py-1 text-xs font-medium text-olive transition-colors hover:border-olive hover:bg-olive hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive"
            type="submit"
          >
            Go
          </button>
        </form>
      </div>
    </header>
  )
}

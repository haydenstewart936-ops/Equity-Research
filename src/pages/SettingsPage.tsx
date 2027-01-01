import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import {
  loadSavedResearch,
  SAVED_RESEARCH_STORAGE_KEY,
  savedResearchErrorMessage,
} from '../data/savedResearch'
import type { SecDisplayUnit } from '../data/secShared'
import {
  loadDefaultDisplayUnit,
  saveDefaultDisplayUnit,
} from '../data/userPreferences'

const CREATOR_NAME = 'Hayden Stewart'
const GITHUB_REPO_URL = 'https://github.com/haydenstewart936-ops/Equity-Research'

interface SavedDataCounts {
  watchlist: number
  notes: number
  dcfProfiles: number
}

export function SettingsPage() {
  const [unit, setUnit] = useState<SecDisplayUnit>(() =>
    loadDefaultDisplayUnit(),
  )
  const [unitStatus, setUnitStatus] = useState<{
    message: string
    isError: boolean
  } | null>(null)

  const [counts, setCounts] = useState<SavedDataCounts | null>(null)
  const [countsError, setCountsError] = useState<string | null>(null)
  const [confirmingClear, setConfirmingClear] = useState(false)
  const [clearStatus, setClearStatus] = useState<{
    message: string
    isError: boolean
  } | null>(null)

  useEffect(() => {
    let active = true

    void loadSavedResearch().then((result) => {
      if (!active) return
      if (result.ok) {
        setCounts({
          watchlist: result.value.watchlist.length,
          notes: result.value.notes.length,
          dcfProfiles: result.value.dcfAssumptions.length,
        })
        setCountsError(null)
      } else {
        setCounts(null)
        setCountsError(savedResearchErrorMessage(result.error))
      }
    })

    return () => {
      active = false
    }
  }, [])

  function handleUnitChange(nextUnit: SecDisplayUnit) {
    setUnit(nextUnit)
    const result = saveDefaultDisplayUnit(nextUnit)
    if (result.ok) {
      setUnitStatus({
        message: `Default unit saved: USD ${nextUnit}.`,
        isError: false,
      })
    } else {
      setUnitStatus({
        message:
          result.error === 'storage-unavailable'
            ? 'Browser storage is unavailable. This setting will apply only temporarily.'
            : 'Could not save display preference to browser storage.',
        isError: true,
      })
    }
  }

  function handleConfirmClear() {
    setClearStatus(null)
    try {
      if (typeof window === 'undefined' || !window.localStorage) {
        setClearStatus({
          message: 'Browser storage is unavailable.',
          isError: true,
        })
        setConfirmingClear(false)
        return
      }

      window.localStorage.removeItem(SAVED_RESEARCH_STORAGE_KEY)
      setCounts({ watchlist: 0, notes: 0, dcfProfiles: 0 })
      setCountsError(null)
      setConfirmingClear(false)
      setClearStatus({
        message:
          'Saved watchlist items, notes, and DCF profiles were cleared. Display preferences were kept.',
        isError: false,
      })
    } catch {
      setConfirmingClear(false)
      setClearStatus({
        message: 'Could not clear saved data from browser storage.',
        isError: true,
      })
    }
  }

  const totalSavedItems = counts
    ? counts.watchlist + counts.notes + counts.dcfProfiles
    : 0

  return (
    <main className="px-4 py-6 text-ink sm:py-8">
      <div className="mx-auto max-w-3xl space-y-5">
        <header>
          <Link
            className="text-sm font-medium text-olive hover:text-olive-hover hover:underline"
            to="/"
          >
            ← Equity Research home
          </Link>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-ink">
            Settings &amp; About
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Display defaults, local browser storage controls, data disclaimers,
            and project details.
          </p>
        </header>

        <section
          aria-labelledby="display-defaults-heading"
          className="rounded-lg border border-rule bg-surface p-4 shadow-sm sm:p-5"
        >
          <h2
            className="text-lg font-semibold text-ink"
            id="display-defaults-heading"
          >
            Display defaults
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Choose the default unit used when opening financial statement pages.
            Changes save immediately in this browser.
          </p>

          <div
            aria-label="Default statement display unit"
            className="mt-3 inline-flex rounded-md border border-rule-strong bg-surface-subtle p-0.5 text-sm"
            role="group"
          >
            <button
              aria-pressed={unit === 'billions'}
              className={`rounded px-3 py-1.5 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive ${
                unit === 'billions'
                  ? 'bg-olive text-white shadow-sm'
                  : 'text-ink-muted hover:text-ink'
              }`}
              onClick={() => handleUnitChange('billions')}
              type="button"
            >
              USD billions
            </button>
            <button
              aria-pressed={unit === 'millions'}
              className={`rounded px-3 py-1.5 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive ${
                unit === 'millions'
                  ? 'bg-olive text-white shadow-sm'
                  : 'text-ink-muted hover:text-ink'
              }`}
              onClick={() => handleUnitChange('millions')}
              type="button"
            >
              USD millions
            </button>
          </div>

          {unitStatus && (
            <p
              className={`mt-2 text-xs ${
                unitStatus.isError ? 'text-brick' : 'text-olive'
              }`}
              role={unitStatus.isError ? 'alert' : 'status'}
            >
              {unitStatus.message}
            </p>
          )}
        </section>

        <section
          aria-labelledby="saved-data-heading"
          className="rounded-lg border border-rule bg-surface p-4 shadow-sm sm:p-5"
        >
          <h2
            className="text-lg font-semibold text-ink"
            id="saved-data-heading"
          >
            Saved local data
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Your watchlist, research notes, and saved DCF assumptions are stored
            locally in this browser only and are not synced to a server.
          </p>

          {countsError ? (
            <p className="mt-3 text-sm text-brick" role="alert">
              {countsError}
            </p>
          ) : counts === null ? (
            <p className="mt-3 text-sm text-ink-muted" role="status">
              Loading saved item counts…
            </p>
          ) : (
            <dl className="mt-3 grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-md border border-rule bg-canvas/60 px-3 py-2.5">
                <dt className="text-xs text-ink-muted">Watchlist items</dt>
                <dd className="mt-0.5 text-xl font-semibold tabular-nums text-ink">
                  {counts.watchlist}
                </dd>
              </div>
              <div className="rounded-md border border-rule bg-canvas/60 px-3 py-2.5">
                <dt className="text-xs text-ink-muted">Research notes</dt>
                <dd className="mt-0.5 text-xl font-semibold tabular-nums text-ink">
                  {counts.notes}
                </dd>
              </div>
              <div className="rounded-md border border-rule bg-canvas/60 px-3 py-2.5">
                <dt className="text-xs text-ink-muted">DCF profiles</dt>
                <dd className="mt-0.5 text-xl font-semibold tabular-nums text-ink">
                  {counts.dcfProfiles}
                </dd>
              </div>
            </dl>
          )}

          <div className="mt-4">
            {!confirmingClear ? (
              <button
                className="rounded-md border border-brick-border bg-brick-soft px-3 py-1.5 text-sm font-medium text-brick transition-colors hover:bg-brick hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brick disabled:cursor-not-allowed disabled:opacity-50"
                disabled={!countsError && totalSavedItems === 0}
                onClick={() => {
                  setConfirmingClear(true)
                  setClearStatus(null)
                }}
                type="button"
              >
                Clear saved local data
              </button>
            ) : (
              <div
                className="flex flex-wrap items-center gap-2 rounded-md border border-brick-border bg-brick-soft p-3 text-sm text-brick"
                role="alert"
              >
                <span className="font-medium">
                  Are you sure? This permanently removes your watchlist, notes,
                  and saved DCF profiles from this browser.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    className="rounded-md bg-brick px-3 py-1 text-xs font-medium text-white hover:bg-brick-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brick"
                    onClick={handleConfirmClear}
                    type="button"
                  >
                    Yes, clear data
                  </button>
                  <button
                    className="rounded-md border border-rule-strong bg-surface px-3 py-1 text-xs font-medium text-ink hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive"
                    onClick={() => setConfirmingClear(false)}
                    type="button"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {clearStatus && (
              <p
                className={`mt-2 text-xs ${
                  clearStatus.isError ? 'text-brick' : 'text-olive'
                }`}
                role={clearStatus.isError ? 'alert' : 'status'}
              >
                {clearStatus.message}
              </p>
            )}
          </div>
          <p className="mt-2 text-xs text-ink-subtle">
            Display defaults are stored separately and are not wiped when you
            clear saved research data.
          </p>
        </section>

        <section
          aria-labelledby="disclaimers-heading"
          className="rounded-lg border border-rule bg-surface p-4 shadow-sm sm:p-5"
        >
          <h2
            className="text-lg font-semibold text-ink"
            id="disclaimers-heading"
          >
            Data sources &amp; disclaimers
          </h2>
          <ul className="mt-2.5 list-disc space-y-1.5 pl-5 text-sm text-ink-muted">
            <li>
              <strong className="font-medium text-ink">
                SEC EDGAR public filings:
              </strong>{' '}
              Financial statements and filing links come from U.S. SEC EDGAR
              public data (Form 10-K, 10-Q, 8-K, and Form 4). Missing values
              display as <span className="font-medium">Unavailable</span> rather
              than zero, and ratios with non-positive denominators display as{' '}
              <span className="font-medium">Not meaningful</span>.
            </li>
            <li>
              <strong className="font-medium text-ink">
                Form 4 metadata limitations:
              </strong>{' '}
              Insider filing entries show filing metadata and direct sec.gov
              links only. Share counts, transaction prices, and buy/sell totals
              are not parsed in this app.
            </li>
            <li>
              <strong className="font-medium text-ink">
                Not investment advice:
              </strong>{' '}
              This application is for educational and research purposes only.
              DCF assumptions and share prices are user-entered estimates rather
              than live market quotes.
            </li>
          </ul>
        </section>

        <section
          aria-labelledby="about-heading"
          className="rounded-lg border border-rule bg-surface p-4 shadow-sm sm:p-5"
        >
          <h2 className="text-lg font-semibold text-ink" id="about-heading">
            About this tool
          </h2>
          <p className="mt-1.5 text-sm text-ink-muted">
            An equity research workspace built on live, audited public filings
            directly from the U.S. SEC EDGAR database, with no scraped mock
            numbers or invented prices.
          </p>

          <ul className="mt-3.5 grid gap-2.5 sm:grid-cols-2">
            <li className="rounded-md border border-rule bg-canvas/60 p-3">
              <p className="text-sm font-medium text-ink">
                Live SEC search &amp; company pages
              </p>
              <p className="mt-0.5 text-xs leading-5 text-ink-muted">
                Look up public U.S. companies by name, ticker, or CIK for five
                fiscal years of Income Statements, Balance Sheets, and Cash Flow
                Statements.
              </p>
            </li>
            <li className="rounded-md border border-rule bg-canvas/60 p-3">
              <p className="text-sm font-medium text-ink">
                Visualizations &amp; ratios
              </p>
              <p className="mt-0.5 text-xs leading-5 text-ink-muted">
                Interactive charts, key margins, YoY growth, balance-sheet
                snapshots, and source-linked filing references (
                <code className="text-[11px]">10-K</code> /{' '}
                <code className="text-[11px]">10-K/A</code>).
              </p>
            </li>
            <li className="rounded-md border border-rule bg-canvas/60 p-3">
              <p className="text-sm font-medium text-ink">
                Side-by-side comparison
              </p>
              <p className="mt-0.5 text-xs leading-5 text-ink-muted">
                Compare 2–4 public companies with shareable URLs, margin and
                revenue charts, and exact fiscal period-end dates.
              </p>
            </li>
            <li className="rounded-md border border-rule bg-canvas/60 p-3">
              <p className="text-sm font-medium text-ink">
                Transparent DCF modeling
              </p>
              <p className="mt-0.5 text-xs leading-5 text-ink-muted">
                Discounted cash flow calculator pre-filled only with verified
                SEC baselines; unsourced assumptions (price, growth, WACC) stay
                blank and editable.
              </p>
            </li>
            <li className="rounded-md border border-rule bg-canvas/60 p-3">
              <p className="text-sm font-medium text-ink">
                Live SEC filings feed
              </p>
              <p className="mt-0.5 text-xs leading-5 text-ink-muted">
                Recent <code className="text-[11px]">8-K</code>,{' '}
                <code className="text-[11px]">10-Q</code>,{' '}
                <code className="text-[11px]">10-K</code>, and{' '}
                <code className="text-[11px]">Form 4</code> insider filing links
                directly from sec.gov.
              </p>
            </li>
            <li className="rounded-md border border-rule bg-canvas/60 p-3">
              <p className="text-sm font-medium text-ink">
                CSV export &amp; local workspace
              </p>
              <p className="mt-0.5 text-xs leading-5 text-ink-muted">
                Formula-safe CSV exports, watchlist, saved DCF profiles, and
                slide-over research notes stored locally in this browser.
              </p>
            </li>
          </ul>

          <p className="mt-3 rounded-md border border-olive-border bg-olive-soft/50 px-3 py-2 text-xs leading-5 text-ink-muted">
            <strong className="font-medium text-ink">Data integrity:</strong>{' '}
            Missing filing values are shown as{' '}
            <span className="font-medium">Unavailable</span> and ratios with
            zero or negative denominators are shown as{' '}
            <span className="font-medium">Not meaningful</span> rather than $0
            or misleading numbers.
          </p>
        </section>

        <section
          aria-labelledby="creator-heading"
          className="rounded-lg border border-rule bg-surface p-4 shadow-sm sm:p-5"
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-olive">
            Creator
          </p>
          <h2
            className="mt-1 text-xl font-semibold text-ink"
            id="creator-heading"
          >
            {CREATOR_NAME}
          </h2>
          <p className="mt-0.5 text-xs font-medium text-ink-subtle">
            Finance Researcher · Political Science Student, University of
            Nevada, Las Vegas (UNLV)
          </p>
          <p className="mt-3 text-sm leading-6 text-ink-muted">
            {CREATOR_NAME} is an undergraduate Political Science student at UNLV
            focused on finance, capital markets, and macroeconomics. As an
            independent finance researcher, he builds practical, transparent
            tools that turn raw SEC filings into clear, readable analysis. He
            created this platform to make fundamental equity research faster,
            better organized, and easier to audit directly back to the primary
            source.
          </p>
          <div className="mt-4">
            <a
              className="inline-flex items-center gap-1 rounded-md border border-olive-border bg-olive-soft px-3 py-1.5 text-xs font-medium text-olive transition-colors hover:border-olive hover:bg-olive hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive"
              href={GITHUB_REPO_URL}
              rel="noreferrer"
              target="_blank"
            >
              View source on GitHub ↗
            </a>
          </div>
        </section>
      </div>
    </main>
  )
}

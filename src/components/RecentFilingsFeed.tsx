import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import {
  filterCorporateFilings,
  formatFilingDateLabel,
  formatFilingSummary,
  type SecFilingFilterTab,
  type SecRecentFiling,
} from '../data/secFilings'

export type RecentFilingsFeedState =
  | { status: 'loading' }
  | { status: 'success'; filings: SecRecentFiling[] }
  | {
      status: 'rate-limit'
      message: string
      retryAfterSeconds: number | null
    }
  | { status: 'error'; message: string; httpStatus: number | null }

const FILTER_TABS: ReadonlyArray<{ id: SecFilingFilterTab; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: '8-K', label: '8-K' },
  { id: '10-Q', label: '10-Q' },
  { id: '10-K', label: '10-K' },
]

function formBadgeClassName(form: string): string {
  const upper = form.toUpperCase()
  if (upper === '10-K' || upper.startsWith('10-K/')) {
    return 'border-olive-border bg-olive-soft text-olive'
  }
  if (upper === '8-K' || upper.startsWith('8-K/')) {
    return 'border-ochre-border bg-ochre-soft text-ochre'
  }
  return 'border-rule-strong bg-surface-subtle text-ink'
}

function FeedStatusNotice({
  state,
  onRetry,
  compact = false,
  unavailableMessage = 'Live company search and featured companies still work normally.',
}: {
  state: Exclude<RecentFilingsFeedState, { status: 'success' }>
  onRetry: () => void
  compact?: boolean
  unavailableMessage?: string
}) {
  if (state.status === 'loading') {
    return (
      <div aria-live="polite" className="mt-3 space-y-2" role="status">
        <div className="h-7 animate-pulse rounded bg-surface-subtle" />
        <div className="h-7 animate-pulse rounded bg-surface-subtle" />
        {!compact && <div className="h-7 animate-pulse rounded bg-surface-subtle" />}
      </div>
    )
  }

  if (state.status === 'rate-limit') {
    return (
      <div
        className="mt-3 rounded-md border border-ochre-border bg-ochre-soft p-3 text-xs text-ochre"
        role="alert"
      >
        <p className="font-semibold">SEC EDGAR rate limit reached</p>
        <p className="mt-0.5">
          {state.message}
          {state.retryAfterSeconds !== null
            ? ` Try again in about ${state.retryAfterSeconds}s.`
            : ''}
        </p>
        <button
          className="mt-2 rounded-md border border-ochre-border bg-surface px-2.5 py-1 text-xs font-medium text-ochre hover:bg-ochre-soft"
          onClick={onRetry}
          type="button"
        >
          Retry
        </button>
      </div>
    )
  }

  return (
    <div
      className="mt-3 rounded-md border border-rule bg-surface-subtle p-3 text-xs text-ink-muted"
      role="status"
    >
      <p className="font-medium text-ink">
        {state.httpStatus === 404
          ? 'Filings feed is not available yet'
          : 'Filings feed is temporarily unavailable'}
      </p>
      <p className="mt-0.5">
        {state.message} {unavailableMessage}
      </p>
      <button
        className="mt-2 rounded-md border border-rule-strong bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:border-olive hover:text-olive"
        onClick={onRetry}
        type="button"
      >
        Retry
      </button>
    </div>
  )
}

export function RecentFilingsTable({
  state,
  filings,
  onRetry,
  title = 'Recent SEC filings',
  subtitle = 'Latest Form 8-K, 10-Q, and 10-K filings directly from sec.gov',
  emptyMessage = 'No recent 8-K, 10-Q, or 10-K filings returned yet.',
  unavailableMessage,
}: {
  state: RecentFilingsFeedState
  filings: SecRecentFiling[]
  onRetry: () => void
  title?: string
  subtitle?: string
  emptyMessage?: string
  unavailableMessage?: string
}) {
  const [activeFilter, setActiveFilter] = useState<SecFilingFilterTab>('ALL')

  const filteredFilings = useMemo(
    () => filterCorporateFilings(filings, activeFilter),
    [filings, activeFilter],
  )

  return (
    <section
      aria-labelledby="recent-filings-heading"
      className="rounded-lg border border-rule bg-surface p-4 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            className="text-lg font-semibold text-ink"
            id="recent-filings-heading"
          >
            {title}
          </h2>
          <p className="text-xs text-ink-muted">{subtitle}</p>
        </div>
        <div
          aria-label="Filter recent SEC filings by form type"
          className="inline-flex rounded-md border border-rule-strong bg-surface-subtle p-0.5 text-xs"
          role="tablist"
        >
          {FILTER_TABS.map((tab) => {
            const isSelected = activeFilter === tab.id
            return (
              <button
                aria-selected={isSelected}
                className={`rounded px-2.5 py-1 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive ${
                  isSelected
                    ? 'bg-olive text-white shadow-sm'
                    : 'text-ink-muted hover:text-ink'
                }`}
                key={tab.id}
                onClick={() => setActiveFilter(tab.id)}
                role="tab"
                type="button"
              >
                {tab.label}
              </button>
            )
          })}
        </div>
      </div>

      {state.status !== 'success' ? (
        <FeedStatusNotice
          onRetry={onRetry}
          state={state}
          unavailableMessage={unavailableMessage}
        />
      ) : filteredFilings.length === 0 ? (
        <p
          className="mt-3 rounded-md border border-dashed border-rule-strong bg-surface-subtle px-3 py-4 text-xs text-ink-muted"
          role="status"
        >
          {activeFilter === 'ALL'
            ? emptyMessage
            : `No ${activeFilter} filings in the current feed.`}
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto rounded-md border border-rule">
          <table className="w-full min-w-[600px] border-collapse text-left text-xs">
            <thead className="border-b border-rule bg-surface-subtle text-ink-muted">
              <tr>
                <th className="px-3 py-2 font-semibold" scope="col">
                  Ticker
                </th>
                <th className="px-3 py-2 font-semibold" scope="col">
                  Company
                </th>
                <th className="px-3 py-2 font-semibold" scope="col">
                  Form
                </th>
                <th className="px-3 py-2 font-semibold" scope="col">
                  Filed
                </th>
                <th className="px-3 py-2 font-semibold" scope="col">
                  Description
                </th>
                <th className="px-3 py-2 text-right font-semibold" scope="col">
                  Filing
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {filteredFilings.map((filing) => (
                <tr
                  className="hover:bg-canvas/70"
                  key={`${filing.cik}-${filing.form}-${filing.filingDate}-${filing.primaryDocument}`}
                >
                  <td className="px-3 py-2 font-semibold">
                    <Link
                      className="text-olive hover:text-olive-hover hover:underline"
                      to={`/sec/${encodeURIComponent(filing.ticker)}`}
                    >
                      {filing.ticker}
                    </Link>
                  </td>
                  <td className="max-w-[180px] truncate px-3 py-2 text-ink">
                    {filing.companyName}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`inline-block rounded border px-1.5 py-0.5 text-[11px] font-semibold ${formBadgeClassName(filing.form)}`}
                    >
                      {filing.form}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 tabular-nums text-ink-muted">
                    {formatFilingDateLabel(filing.filingDate)}
                  </td>
                  <td className="max-w-[220px] truncate px-3 py-2 text-ink-muted">
                    {formatFilingSummary(filing)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    <a
                      className="font-medium text-olive hover:text-olive-hover hover:underline"
                      href={filing.filingUrl}
                      rel="noreferrer"
                      target="_blank"
                    >
                      SEC.gov ↗
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

export function InsiderFilingsPanel({
  state,
  filings,
  onRetry,
  unavailableMessage,
  emptyMessage = 'No Form 4 disclosures in the current feed.',
}: {
  state: RecentFilingsFeedState
  filings: SecRecentFiling[]
  onRetry: () => void
  unavailableMessage?: string
  emptyMessage?: string
}) {
  return (
    <section
      aria-labelledby="insider-filings-heading"
      className="rounded-lg border border-rule bg-surface p-4 shadow-sm"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          className="text-lg font-semibold text-ink"
          id="insider-filings-heading"
        >
          Insider filings
        </h2>
        <span className="text-xs text-ink-subtle">Form 4 &amp; 4/A</span>
      </div>
      <p className="mt-0.5 text-xs text-ink-muted">
        Recent ownership disclosures linked to SEC EDGAR. Share counts are not
        parsed in this summary.
      </p>

      {state.status !== 'success' ? (
        <FeedStatusNotice
          compact
          onRetry={onRetry}
          state={state}
          unavailableMessage={unavailableMessage}
        />
      ) : filings.length === 0 ? (
        <p
          className="mt-3 rounded-md border border-dashed border-rule-strong bg-surface-subtle px-3 py-4 text-xs text-ink-muted"
          role="status"
        >
          {emptyMessage}
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {filings.map((filing) => (
            <li
              className="rounded-md border border-rule bg-canvas/50 p-2.5 text-xs"
              key={`${filing.cik}-${filing.form}-${filing.filingDate}-${filing.primaryDocument}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <Link
                    className="shrink-0 font-semibold text-olive hover:text-olive-hover hover:underline"
                    to={`/sec/${encodeURIComponent(filing.ticker)}`}
                  >
                    {filing.ticker}
                  </Link>
                  <span className="shrink-0 rounded border border-rule-strong bg-surface px-1.5 py-0.5 text-[10px] font-semibold text-ink">
                    Form {filing.form}
                  </span>
                </div>
                <span className="shrink-0 tabular-nums text-ink-subtle">
                  {formatFilingDateLabel(filing.filingDate)}
                </span>
              </div>
              <p className="mt-1 truncate text-ink">{filing.companyName}</p>
              {filing.primaryDocDescription && (
                <p className="mt-0.5 line-clamp-2 text-ink-muted">
                  {filing.primaryDocDescription}
                </p>
              )}
              <div className="mt-1.5">
                <a
                  className="font-medium text-olive hover:text-olive-hover hover:underline"
                  href={filing.filingUrl}
                  rel="noreferrer"
                  target="_blank"
                >
                  Open Form {filing.form} on SEC.gov ↗
                </a>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

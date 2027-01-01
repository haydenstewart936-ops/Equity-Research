import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  buildSecCompareCsvFilename,
  buildSecCompareMarginChartData,
  buildSecCompareRevenueChartData,
  compareSnapshotsToCsv,
  extractLatestCompareMetrics,
  SEC_COMPARE_MAX_TICKERS,
  SEC_COMPARE_MIN_TICKERS,
  SEC_COMPARE_QUICK_ADD_TICKERS,
  type SecCompareCompanySnapshot,
  type SecCompareMarginChartPoint,
  type SecCompareRevenueChartPoint,
} from '../data/secCompare'
import {
  SecFetchError,
  type SecDisplayUnit,
} from '../data/secIncomeStatement'
import {
  fetchSecCompanyIncomeStatement,
  SEC_SEARCH_DEBOUNCE_MS,
  searchSecCompanies,
  shouldRunSecSearch,
} from '../data/secMultiCompany'
import { formatSecAxisTick } from '../data/secShared'
import type {
  SecMultiCompanyIncomeStatementResponse,
  SecTickerSearchMatch,
} from '../types/secMultiCompany'
import { ExportCsvButton } from './ExportCsvButton'
import { RoundedBarShape, SecChartTooltip } from './SecChartParts'

interface SecCompanyCompareProps {
  tickers: string[]
  onTickersChange: (nextTickers: string[]) => void
}

type TickerFetchState =
  | { status: 'loading' }
  | { status: 'success'; data: SecMultiCompanyIncomeStatementResponse }
  | { status: 'rate-limit'; message: string; retryAfterSeconds: number | null }
  | { status: 'error'; message: string; httpStatus: number | null }

const MARGIN_SERIES = [
  { key: 'operatingMarginPercent', label: 'Operating margin', color: '#3F5A36' },
  { key: 'netMarginPercent', label: 'Net margin', color: '#7A8F71' },
] as const

const REVENUE_SERIES = [
  { key: 'revenue', label: 'Revenue', color: '#3F5A36' },
] as const

function MarginTooltip({
  active,
  payload,
}: {
  active?: boolean
  payload?: ReadonlyArray<{ payload?: SecCompareMarginChartPoint }>
}) {
  const point = payload?.[0]?.payload
  if (!active || !point) return null

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3 text-sm shadow-md">
      <p className="font-semibold text-slate-900">{point.companyName}</p>
      <p className="text-xs text-slate-500">
        {point.ticker} · Ended {point.periodEndLabel}
      </p>
      <dl className="mt-2 space-y-1">
        {MARGIN_SERIES.map((series) => {
          const val = point[series.key]
          return (
            <div className="flex items-center justify-between gap-6" key={series.key}>
              <dt className="flex items-center gap-2 text-slate-700">
                <span
                  aria-hidden="true"
                  className="inline-block h-2.5 w-2.5 rounded-sm"
                  style={{ backgroundColor: series.color }}
                />
                {series.label}
              </dt>
              <dd
                className={`tabular-nums ${
                  val === null ? 'italic text-slate-500' : 'font-medium text-slate-900'
                }`}
              >
                {val === null ? 'Unavailable' : `${val.toFixed(1)}%`}
              </dd>
            </div>
          )
        })}
      </dl>
    </div>
  )
}

function MetricRow({
  label,
  snapshots,
  getValue,
}: {
  label: string
  snapshots: SecCompareCompanySnapshot[]
  getValue: (snap: SecCompareCompanySnapshot) => {
    value: number | null
    formattedValue: string
  }
}) {
  return (
    <tr className="border-b border-slate-100 text-slate-800 last:border-b-0">
      <th className="px-3 py-2.5 text-left font-medium" scope="row">
        {label}
      </th>
      {snapshots.map((snap) => {
        const cell = getValue(snap)
        return (
          <td className="px-3 py-2.5 text-right tabular-nums" key={`${label}-${snap.ticker}`}>
            {cell.value === null ? (
              <span className="italic text-slate-500">{cell.formattedValue}</span>
            ) : (
              cell.formattedValue
            )}
          </td>
        )
      })}
    </tr>
  )
}

export function SecCompanyCompare({
  tickers,
  onTickersChange,
}: SecCompanyCompareProps) {
  const [unit, setUnit] = useState<SecDisplayUnit>('billions')
  const [searchQuery, setSearchQuery] = useState('')
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'error'>(
    'idle',
  )
  const [searchState, setSearchState] = useState<{
    query: string
    matches: SecTickerSearchMatch[]
    error: string | null
  } | null>(null)
  const [dataByTicker, setDataByTicker] = useState<
    Record<string, TickerFetchState>
  >({})

  const mountedRef = useRef(true)
  const inFlightRef = useRef<Set<string>>(new Set())
  const copyTimerRef = useRef<number | null>(null)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  const handleCopyLink = useCallback(async () => {
    const url = window.location.href
    let copied = false

    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(url)
        copied = true
      } catch {
        copied = false
      }
    }

    if (!copied) {
      try {
        const textarea = document.createElement('textarea')
        textarea.value = url
        textarea.setAttribute('readonly', '')
        textarea.style.position = 'fixed'
        textarea.style.opacity = '0'
        document.body.appendChild(textarea)
        textarea.select()
        copied = document.execCommand('copy')
        document.body.removeChild(textarea)
      } catch {
        copied = false
      }
    }

    if (!mountedRef.current) return
    setCopyStatus(copied ? 'copied' : 'error')
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current)
    }
    copyTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) {
        setCopyStatus('idle')
      }
      copyTimerRef.current = null
    }, 2000)
  }, [])

  const fetchTicker = useCallback(async (ticker: string) => {
    if (inFlightRef.current.has(ticker)) return
    inFlightRef.current.add(ticker)

    setDataByTicker((current) => ({
      ...current,
      [ticker]: { status: 'loading' },
    }))

    try {
      const data = await fetchSecCompanyIncomeStatement(ticker)
      if (!mountedRef.current) return
      setDataByTicker((current) => ({
        ...current,
        [ticker]: { status: 'success', data },
      }))
    } catch (error) {
      if (!mountedRef.current) return
      if (error instanceof SecFetchError && error.kind === 'rate-limit') {
        setDataByTicker((current) => ({
          ...current,
          [ticker]: {
            status: 'rate-limit',
            message: error.message,
            retryAfterSeconds: error.retryAfterSeconds,
          },
        }))
      } else {
        setDataByTicker((current) => ({
          ...current,
          [ticker]: {
            status: 'error',
            message:
              error instanceof SecFetchError
                ? error.message
                : 'Unable to load SEC income statement data.',
            httpStatus: error instanceof SecFetchError ? error.status : null,
          },
        }))
      }
    } finally {
      inFlightRef.current.delete(ticker)
    }
  }, [])

  useEffect(() => {
    for (const ticker of tickers) {
      if (!dataByTicker[ticker] && !inFlightRef.current.has(ticker)) {
        void fetchTicker(ticker)
      }
    }
  }, [dataByTicker, fetchTicker, tickers])

  const trimmedQuery = searchQuery.trim()
  useEffect(() => {
    if (!shouldRunSecSearch(trimmedQuery)) return

    const controller = new AbortController()
    let active = true

    const timerId = window.setTimeout(() => {
      async function run() {
        try {
          const matches = await searchSecCompanies(trimmedQuery, {
            signal: controller.signal,
          })
          if (active) {
            setSearchState({ query: trimmedQuery, matches, error: null })
          }
        } catch (error) {
          if (
            !active ||
            (error instanceof DOMException && error.name === 'AbortError')
          ) {
            return
          }
          setSearchState({
            query: trimmedQuery,
            matches: [],
            error:
              error instanceof SecFetchError
                ? error.message
                : 'Unable to search SEC companies.',
          })
        }
      }
      void run()
    }, SEC_SEARCH_DEBOUNCE_MS)

    return () => {
      active = false
      window.clearTimeout(timerId)
      controller.abort()
    }
  }, [trimmedQuery])

  function addTicker(rawTicker: string) {
    const ticker = rawTicker.trim().toUpperCase()
    if (tickers.includes(ticker) || tickers.length >= SEC_COMPARE_MAX_TICKERS) {
      return
    }
    onTickersChange([...tickers, ticker])
    setSearchQuery('')
  }

  function removeTicker(ticker: string) {
    onTickersChange(tickers.filter((item) => item !== ticker))
  }

  const currentSearch =
    shouldRunSecSearch(trimmedQuery) && searchState?.query === trimmedQuery
      ? searchState
      : null
  const isSearching = shouldRunSecSearch(trimmedQuery) && !currentSearch

  const snapshots = useMemo(() => {
    return tickers
      .map((ticker) => {
        const entry = dataByTicker[ticker]
        if (entry?.status !== 'success') return null
        return extractLatestCompareMetrics(entry.data, unit)
      })
      .filter((item): item is SecCompareCompanySnapshot => item !== null)
  }, [dataByTicker, tickers, unit])

  const chartData = useMemo(
    () => buildSecCompareMarginChartData(snapshots),
    [snapshots],
  )
  const revenueChartData = useMemo(
    () => buildSecCompareRevenueChartData(snapshots, unit),
    [snapshots, unit],
  )
  const hasAnyChartValue = chartData.some(
    (point) =>
      point.operatingMarginPercent !== null || point.netMarginPercent !== null,
  )
  const hasMissingChartValue = chartData.some(
    (point) =>
      point.operatingMarginPercent === null || point.netMarginPercent === null,
  )
  const hasAnyRevenueValue = revenueChartData.some(
    (point) => point.revenue !== null,
  )
  const hasMissingRevenueValue = revenueChartData.some(
    (point) => point.revenue === null,
  )

  const canAddMore = tickers.length < SEC_COMPARE_MAX_TICKERS

  return (
    <div className="space-y-5">
      <div className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50/30 p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <label
              className="block text-sm font-medium text-slate-900"
              htmlFor="sec-compare-search"
            >
              Add public companies ({tickers.length}/{SEC_COMPARE_MAX_TICKERS})
            </label>
            <p className="text-xs text-slate-600">
              Select {SEC_COMPARE_MIN_TICKERS}–{SEC_COMPARE_MAX_TICKERS} SEC EDGAR companies to compare. Selections are saved in the URL.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div
              aria-label="Currency display unit"
              className="inline-flex rounded-md border border-slate-300 bg-slate-100 p-0.5 text-sm"
              role="group"
            >
              <button
                aria-pressed={unit === 'billions'}
                className={`rounded px-3 py-1.5 font-medium transition-colors ${
                  unit === 'billions'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                onClick={() => setUnit('billions')}
                type="button"
              >
                USD billions
              </button>
              <button
                aria-pressed={unit === 'millions'}
                className={`rounded px-3 py-1.5 font-medium transition-colors ${
                  unit === 'millions'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                onClick={() => setUnit('millions')}
                type="button"
              >
                USD millions
              </button>
            </div>
            <ExportCsvButton
              disabled={snapshots.length === 0}
              filename={buildSecCompareCsvFilename(
                snapshots.map((snap) => snap.ticker),
                unit,
              )}
              getCsv={() => compareSnapshotsToCsv(snapshots, unit)}
            />
            <button
              aria-label="Copy comparison URL to clipboard"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 transition-colors hover:border-olive hover:text-olive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive disabled:cursor-not-allowed disabled:opacity-50"
              disabled={tickers.length === 0}
              onClick={() => void handleCopyLink()}
              type="button"
            >
              {copyStatus === 'copied'
                ? 'Copied'
                : copyStatus === 'error'
                  ? 'Copy failed'
                  : 'Copy link'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-600">Quick add:</span>
          {SEC_COMPARE_QUICK_ADD_TICKERS.map((quickTicker) => {
            const selected = tickers.includes(quickTicker)
            return (
              <button
                className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                  selected
                    ? 'bg-emerald-700 text-white'
                    : canAddMore
                      ? 'border border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-100'
                      : 'cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-400'
                }`}
                disabled={selected || !canAddMore}
                key={quickTicker}
                onClick={() => addTicker(quickTicker)}
                type="button"
              >
                {selected ? `✓ ${quickTicker}` : `+ ${quickTicker}`}
              </button>
            )
          })}
        </div>

        <div>
          <input
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-200 disabled:bg-slate-100 sm:max-w-md"
            disabled={!canAddMore}
            id="sec-compare-search"
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder={
              canAddMore
                ? 'Search SEC companies (e.g., COST, BRK.B, Alphabet)'
                : 'Maximum of 4 companies selected'
            }
            type="search"
            value={searchQuery}
          />
          {isSearching && (
            <p className="mt-2 text-xs text-slate-600" role="status">
              Searching SEC EDGAR…
            </p>
          )}
          {currentSearch?.error && (
            <p className="mt-2 text-xs text-rose-700" role="alert">
              {currentSearch.error}
            </p>
          )}
          {currentSearch && !currentSearch.error && currentSearch.matches.length > 0 && (
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {currentSearch.matches.slice(0, 6).map((match) => {
                const alreadyAdded = tickers.includes(match.ticker.toUpperCase())
                return (
                  <li key={`${match.cik}-${match.ticker}`}>
                    <button
                      className="flex w-full items-center justify-between rounded-md border border-emerald-200 bg-white px-3 py-2 text-left text-sm hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-60"
                      disabled={alreadyAdded || !canAddMore}
                      onClick={() => addTicker(match.ticker)}
                      type="button"
                    >
                      <span className="truncate font-medium text-slate-900">
                        {match.title}
                      </span>
                      <span className="ml-2 shrink-0 text-xs font-semibold text-emerald-800">
                        {alreadyAdded ? 'Added' : `+ ${match.ticker}`}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        {tickers.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {tickers.map((ticker) => (
              <span
                className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-white px-3 py-1 text-xs font-semibold text-emerald-950"
                key={ticker}
              >
                {ticker}
                <button
                  aria-label={`Remove ${ticker}`}
                  className="rounded-md text-emerald-700 hover:text-rose-700"
                  onClick={() => removeTicker(ticker)}
                  type="button"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {tickers.length < SEC_COMPARE_MIN_TICKERS && (
        <p className="rounded-md bg-slate-50 p-4 text-sm text-slate-700" role="status">
          Select at least {SEC_COMPARE_MIN_TICKERS} companies above to compare them side by side.
        </p>
      )}

      {tickers.some((ticker) => {
        const entry = dataByTicker[ticker]
        return (
          entry?.status === 'loading' ||
          entry?.status === 'rate-limit' ||
          entry?.status === 'error'
        )
      }) && (
        <div className="space-y-2">
          {tickers.map((ticker) => {
            const entry = dataByTicker[ticker]
            if (!entry || entry.status === 'success') return null
            if (entry.status === 'loading') {
              return (
                <p
                  className="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-600"
                  key={`status-${ticker}`}
                  role="status"
                >
                  Loading {ticker} from SEC EDGAR…
                </p>
              )
            }
            return (
              <div
                className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm ${
                  entry.status === 'rate-limit'
                    ? 'border-amber-300 bg-amber-50 text-amber-950'
                    : 'border-rose-300 bg-rose-50 text-rose-950'
                }`}
                key={`status-${ticker}`}
                role="alert"
              >
                <span>
                  <strong>{ticker}</strong>:{' '}
                  {entry.message}
                  {entry.status === 'rate-limit' && entry.retryAfterSeconds !== null
                    ? ` (retry in ~${entry.retryAfterSeconds}s)`
                    : ''}
                  {entry.status === 'error' && entry.httpStatus !== null
                    ? ` (HTTP ${entry.httpStatus})`
                    : ''}
                </span>
                <button
                  className="rounded bg-white px-2.5 py-1 text-xs font-medium text-slate-900 shadow-sm hover:bg-slate-100"
                  onClick={() => void fetchTicker(ticker)}
                  type="button"
                >
                  Retry
                </button>
              </div>
            )
          })}
        </div>
      )}

      {snapshots.length > 0 && (
        <>
          <div>
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <thead className="bg-slate-50">
                  <tr className="border-b border-slate-200">
                    <th className="px-3 py-2.5 font-semibold text-slate-900" scope="col">
                      Metric{' '}
                      <span className="font-normal text-slate-500">
                        (USD {unit})
                      </span>
                    </th>
                    {snapshots.map((snap) => (
                      <th
                        className="px-3 py-2.5 text-right font-semibold text-slate-900"
                        key={snap.ticker}
                        scope="col"
                      >
                        <Link
                          className="block text-emerald-800 hover:underline"
                          to={`/sec/${encodeURIComponent(snap.ticker)}`}
                        >
                          {snap.ticker}
                        </Link>
                        <span className="mt-0.5 block text-xs font-normal text-slate-600">
                          {snap.fiscalYearLabel} · Ended {snap.periodEndLabel}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <MetricRow getValue={(s) => s.revenue} label="Revenue" snapshots={snapshots} />
                  <MetricRow
                    getValue={(s) => s.operatingIncome}
                    label="Operating income"
                    snapshots={snapshots}
                  />
                  <MetricRow getValue={(s) => s.netIncome} label="Net income" snapshots={snapshots} />
                  <MetricRow
                    getValue={(s) => s.yoyRevenueGrowth}
                    label="YoY revenue growth"
                    snapshots={snapshots}
                  />
                  <MetricRow
                    getValue={(s) => s.operatingMargin}
                    label="Operating margin"
                    snapshots={snapshots}
                  />
                  <MetricRow
                    getValue={(s) => s.netProfitMargin}
                    label="Net profit margin"
                    snapshots={snapshots}
                  />
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Each column uses that company’s latest available annual Form 10-K
              period; exact period-end dates are shown because fiscal year-ends
              differ across companies. Missing values show Unavailable; zero or
              negative denominators show Not meaningful.
            </p>
          </div>

          {(hasAnyRevenueValue || hasAnyChartValue) && (
            <div
              className={`grid gap-4 ${
                hasAnyRevenueValue && hasAnyChartValue ? 'lg:grid-cols-2' : ''
              }`}
            >
              {hasAnyRevenueValue && (
                <figure
                  aria-label={`Bar chart comparing latest annual Revenue in USD ${unit} across selected SEC companies`}
                  className="rounded-lg border border-slate-200 bg-white p-4"
                >
                  <div className="mb-3">
                    <h2 className="text-lg font-semibold text-slate-900">
                      Revenue comparison (USD {unit})
                    </h2>
                    <p className="mt-1 text-sm text-slate-600">
                      Latest annual Form 10-K revenue side by side.
                    </p>
                  </div>
                  <div className="h-80 w-full">
                    <ResponsiveContainer height="100%" width="100%">
                      <BarChart
                        data={revenueChartData}
                        margin={{ top: 12, right: 16, left: 12, bottom: 8 }}
                      >
                        <CartesianGrid
                          stroke="#E4E0D5"
                          strokeDasharray="3 3"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="ticker"
                          tick={{ fill: '#454D47', fontSize: 12 }}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fill: '#5C635E', fontSize: 12 }}
                          tickFormatter={(val: number) =>
                            formatSecAxisTick(val, unit)
                          }
                          tickLine={false}
                          width={unit === 'millions' ? 88 : 72}
                        />
                        <ReferenceLine stroke="#A7ABA4" y={0} />
                        <Tooltip
                          content={
                            <SecChartTooltip<SecCompareRevenueChartPoint>
                              series={REVENUE_SERIES}
                              unit={unit}
                            />
                          }
                        />
                        <Legend
                          wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
                        />
                        {REVENUE_SERIES.map((series) => (
                          <Bar
                            dataKey={series.key}
                            fill={series.color}
                            key={series.key}
                            maxBarSize={48}
                            name={series.label}
                            shape={<RoundedBarShape />}
                          />
                        ))}
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <figcaption className="mt-2 text-xs text-slate-500">
                    Values match the table above in USD {unit}.
                    {hasMissingRevenueValue
                      ? ' Missing values are omitted from the chart rather than plotted as $0.'
                      : ' Source: SEC EDGAR Form 10-K / 10-K/A filings.'}
                  </figcaption>
                </figure>
              )}

              {hasAnyChartValue && (
                <figure
                  aria-label="Grouped bar chart comparing Operating margin and Net profit margin across selected SEC companies"
                  className="rounded-lg border border-slate-200 bg-white p-4"
                >
                  <div className="mb-3">
                    <h2 className="text-lg font-semibold text-slate-900">
                      Operating margin vs. net profit margin
                    </h2>
                    <p className="mt-1 text-sm text-slate-600">
                      Latest annual Form 10-K profitability comparison.
                    </p>
                  </div>
                  <div className="h-80 w-full">
                    <ResponsiveContainer height="100%" width="100%">
                      <BarChart
                        data={chartData}
                        margin={{ top: 12, right: 16, left: 12, bottom: 8 }}
                      >
                        <CartesianGrid
                          stroke="#E4E0D5"
                          strokeDasharray="3 3"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="ticker"
                          tick={{ fill: '#454D47', fontSize: 12 }}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fill: '#5C635E', fontSize: 12 }}
                          tickFormatter={(val: number) => `${val}%`}
                          tickLine={false}
                          width={56}
                        />
                        <ReferenceLine stroke="#A7ABA4" y={0} />
                        <Tooltip content={<MarginTooltip />} />
                        <Legend
                          wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
                        />
                        {MARGIN_SERIES.map((series) => (
                          <Bar
                            dataKey={series.key}
                            fill={series.color}
                            key={series.key}
                            maxBarSize={48}
                            name={series.label}
                            shape={<RoundedBarShape />}
                          />
                        ))}
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <figcaption className="mt-2 text-xs text-slate-500">
                    Source: SEC EDGAR Form 10-K / 10-K/A filings.
                    {hasMissingChartValue
                      ? ' Missing or non-meaningful margins are omitted rather than plotted as 0%.'
                      : ' Click any ticker in the table above to view its full income statement.'}
                  </figcaption>
                </figure>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}

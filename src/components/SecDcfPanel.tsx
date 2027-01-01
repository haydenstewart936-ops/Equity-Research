import { useEffect, useMemo, useState } from 'react'
import {
  formatSecDate,
  formatSecPercent,
  formatSecPeriodRange,
  safeSecFilingUrl,
} from '../data/secIncomeStatement'
import {
  buildDefaultSecDcfFields,
  calculateSecDcf,
  parseSecDcfFields,
  type SecDcfAssumptionFields,
  type SecDcfFieldKey,
} from '../data/secDcf'
import {
  deleteDcfAssumptions,
  getSavedDcfAssumptions,
  savedResearchErrorMessage,
  saveDcfAssumptions,
} from '../data/savedResearch'
import type {
  SecTickerDcfDefaults,
  SecTickerDcfSource,
} from '../lib/secTickerDcf'
import type {
  SecAaplBalanceSheetResponse,
  SecAaplCashFlowStatementResponse,
  SecAaplIncomeStatementResponse,
} from '../types/sec'

type SecDcfPanelProps = { ticker: string; livePrice?: number } & (
  | {
      kind: 'apple'
      incomeStatement: SecAaplIncomeStatementResponse
      balanceSheet: SecAaplBalanceSheetResponse
      cashFlow: SecAaplCashFlowStatementResponse
    }
  | {
      kind: 'dynamic'
      defaults: SecTickerDcfDefaults
    }
)

interface PanelDefaults {
  companyName: string
  fields: SecDcfAssumptionFields
  fiscalYear: number
  periodEndLabel: string
  missingItems: string[]
  sources: Partial<
    Record<SecDcfFieldKey, readonly SecTickerDcfSource[]>
  >
  isDynamic: boolean
}

function panelDefaults(props: SecDcfPanelProps): PanelDefaults {
  if (props.kind === 'dynamic') {
    return {
      companyName: props.defaults.companyName,
      fields: props.defaults.fields,
      fiscalYear: props.defaults.fiscalYear,
      periodEndLabel: formatSecDate(props.defaults.periodEnd),
      missingItems: props.defaults.missingItems,
      sources: props.defaults.sources,
      isDynamic: true,
    }
  }

  const defaults = buildDefaultSecDcfFields(
    props.incomeStatement,
    props.balanceSheet,
    props.cashFlow,
  )
  const source = defaults.meta.dilutedSharesSource
  return {
    companyName: props.incomeStatement.companyName,
    fields: defaults.fields,
    fiscalYear: defaults.meta.fiscalYear,
    periodEndLabel: defaults.meta.periodEndLabel,
    missingItems: defaults.meta.missingItems,
    sources: {
      dilutedSharesMillions: source
        ? [
            {
              tag: source.tag,
              form: source.form,
              accessionNumber: source.accessionNumber,
              filed: source.filed,
              filingUrl: source.filingUrl,
              periodStart: source.period.start,
              periodEnd: source.period.end,
            },
          ]
        : [],
    },
    isDynamic: false,
  }
}

interface FieldDefinition {
  key: SecDcfFieldKey
  label: string
  unit: string
  step: string
  group: 'market' | 'operating' | 'capital'
}

const FIELDS: ReadonlyArray<FieldDefinition> = [
  {
    key: 'currentSharePriceUsd',
    label: 'Current share price',
    unit: 'USD/share',
    step: '0.01',
    group: 'market',
  },
  {
    key: 'dilutedSharesMillions',
    label: 'Weighted-average diluted shares',
    unit: 'million shares',
    step: '0.000001',
    group: 'market',
  },
  {
    key: 'baseRevenueUsdMillions',
    label: 'Base revenue (10-K)',
    unit: 'USD M',
    step: '1',
    group: 'operating',
  },
  {
    key: 'revenueGrowth',
    label: 'Annual revenue growth',
    unit: '%',
    step: '0.1',
    group: 'operating',
  },
  {
    key: 'operatingMargin',
    label: 'Operating margin',
    unit: '%',
    step: '0.1',
    group: 'operating',
  },
  {
    key: 'taxRate',
    label: 'Effective tax rate',
    unit: '%',
    step: '0.1',
    group: 'operating',
  },
  {
    key: 'daPercentOfRevenue',
    label: 'D&A % of revenue',
    unit: '%',
    step: '0.1',
    group: 'operating',
  },
  {
    key: 'capexPercentOfRevenue',
    label: 'CapEx % of revenue',
    unit: '%',
    step: '0.1',
    group: 'operating',
  },
  {
    key: 'workingCapitalPercentOfRevenue',
    label: 'Working capital % of revenue',
    unit: '%',
    step: '0.1',
    group: 'operating',
  },
  {
    key: 'riskFreeRate',
    label: 'Risk-free rate',
    unit: '%',
    step: '0.1',
    group: 'capital',
  },
  { key: 'beta', label: 'Beta', unit: 'x', step: '0.01', group: 'capital' },
  {
    key: 'equityRiskPremium',
    label: 'Equity risk premium',
    unit: '%',
    step: '0.1',
    group: 'capital',
  },
  {
    key: 'costOfDebt',
    label: 'Pre-tax cost of debt',
    unit: '%',
    step: '0.1',
    group: 'capital',
  },
  {
    key: 'terminalGrowth',
    label: 'Terminal growth rate (g)',
    unit: '%',
    step: '0.1',
    group: 'capital',
  },
  {
    key: 'totalDebtUsdMillions',
    label: 'Total debt (10-K)',
    unit: 'USD M',
    step: '1',
    group: 'capital',
  },
  {
    key: 'cashAndSecuritiesUsdMillions',
    label: 'Cash & marketable securities (10-K)',
    unit: 'USD M',
    step: '1',
    group: 'capital',
  },
]

const USER_ASSUMPTION_KEYS = new Set<SecDcfFieldKey>([
  'currentSharePriceUsd',
  'revenueGrowth',
  'workingCapitalPercentOfRevenue',
  'riskFreeRate',
  'beta',
  'equityRiskPremium',
  'costOfDebt',
  'terminalGrowth',
])

const millionsFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0,
})

const priceFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

function fmtMillions(value: number): string {
  const rounded = millionsFormatter.format(Math.abs(value))
  return value < 0 ? `($${rounded}M)` : `$${rounded}M`
}

function fmtPrice(value: number): string {
  const rounded = priceFormatter.format(Math.abs(value))
  return value < 0 ? `-$${rounded}` : `$${rounded}`
}

function mergeSavedFields(
  defaults: SecDcfAssumptionFields,
  savedFields: Record<string, string>,
): SecDcfAssumptionFields {
  const fields = { ...defaults }
  for (const { key } of FIELDS) {
    if (Object.hasOwn(savedFields, key) && typeof savedFields[key] === 'string') {
      fields[key] = savedFields[key]
    }
  }
  return fields
}

function formatSavedAt(timestamp: string): string {
  const date = new Date(timestamp)
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : timestamp
}

export function SecDcfPanel(props: SecDcfPanelProps) {
  const { kind, ticker } = props
  const dynamicDefaults = kind === 'dynamic' ? props.defaults : null
  const incomeStatement = kind === 'apple' ? props.incomeStatement : null
  const balanceSheet = kind === 'apple' ? props.balanceSheet : null
  const cashFlow = kind === 'apple' ? props.cashFlow : null
  const defaults = useMemo(() => {
    if (kind === 'dynamic') {
      if (!dynamicDefaults) {
        throw new Error('Dynamic DCF defaults are required.')
      }
      return panelDefaults({ kind, ticker, defaults: dynamicDefaults })
    }

    if (!incomeStatement || !balanceSheet || !cashFlow) {
      throw new Error('Apple financial statements are required for its DCF.')
    }
    return panelDefaults({
      kind,
      ticker,
      incomeStatement,
      balanceSheet,
      cashFlow,
    })
  }, [
    balanceSheet,
    cashFlow,
    dynamicDefaults,
    incomeStatement,
    kind,
    ticker,
  ])
  const [fields, setFields] = useState<SecDcfAssumptionFields>(defaults.fields)
  const [touched, setTouched] = useState<Set<SecDcfFieldKey>>(() => new Set())
  const [loadedDefaults, setLoadedDefaults] =
    useState<SecDcfAssumptionFields | null>(null)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)
  const [storageBusy, setStorageBusy] = useState(false)
  const [storageMessage, setStorageMessage] = useState<string | null>(null)
  const [storageError, setStorageError] = useState(false)
  const isLoadingSaved = loadedDefaults !== defaults.fields

  useEffect(() => {
    let active = true
    void getSavedDcfAssumptions(ticker).then((result) => {
      if (!active) return

      if (!result.ok) {
        setFields(defaults.fields)
        setSavedAt(null)
        setHasUnsavedChanges(false)
        setStorageMessage(savedResearchErrorMessage(result.error))
        setStorageError(true)
      } else if (result.value) {
        setFields(mergeSavedFields(defaults.fields, result.value.fields))
        setSavedAt(result.value.savedAt)
        setHasUnsavedChanges(false)
        setStorageMessage(null)
        setStorageError(false)
      } else {
        setFields(defaults.fields)
        setSavedAt(null)
        setHasUnsavedChanges(false)
        setStorageMessage(null)
        setStorageError(false)
      }

      setTouched(new Set())
      setLoadedDefaults(defaults.fields)
    })

    return () => {
      active = false
    }
  }, [defaults.fields, ticker])

  const parsed = parseSecDcfFields(fields, defaults.fiscalYear)
  const calculation = parsed.valid ? calculateSecDcf(parsed.assumptions) : null
  const output = calculation?.valid ? calculation.output : null

  function updateField(key: SecDcfFieldKey, value: string) {
    setFields((current) => ({ ...current, [key]: value }))
    setTouched((current) => new Set(current).add(key))
    setHasUnsavedChanges(true)
    setStorageMessage(null)
    setStorageError(false)
  }

  async function handleSaveAssumptions() {
    setStorageBusy(true)
    setStorageMessage(null)
    const result = await saveDcfAssumptions(ticker, fields)
    if (result.ok) {
      setSavedAt(result.value.savedAt)
      setHasUnsavedChanges(false)
      setStorageMessage('Assumptions saved successfully.')
      setStorageError(false)
    } else {
      setStorageMessage(savedResearchErrorMessage(result.error))
      setStorageError(true)
    }
    setStorageBusy(false)
  }

  async function handleResetToDefaults() {
    setStorageBusy(true)
    setStorageMessage(null)
    const result = await deleteDcfAssumptions(ticker)
    if (result.ok) {
      setFields(defaults.fields)
      setTouched(new Set())
      setSavedAt(null)
      setHasUnsavedChanges(false)
      setStorageMessage(
        result.value
          ? 'Saved assumptions cleared; defaults restored.'
          : 'Defaults restored.',
      )
      setStorageError(false)
    } else {
      setFields(defaults.fields)
      setTouched(new Set())
      setHasUnsavedChanges(savedAt !== null)
      setStorageMessage(savedResearchErrorMessage(result.error))
      setStorageError(true)
    }
    setStorageBusy(false)
  }

  function renderField(definition: FieldDefinition) {
    const error =
      parsed.valid || !touched.has(definition.key)
        ? undefined
        : parsed.fieldErrors[definition.key]
    const sources = defaults.sources[definition.key] ?? []
    const hasSourceDescription = defaults.isDynamic || sources.length > 0
    const sourceId = `sec-dcf-source-${definition.key}`
    const showUseLivePrice =
      definition.key === 'currentSharePriceUsd' &&
      props.livePrice !== undefined &&
      Number.isFinite(props.livePrice) &&
      props.livePrice > 0
    return (
      <div className="min-w-0" key={definition.key}>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <label
            className="block text-xs font-medium text-slate-800 sm:text-sm"
            htmlFor={`sec-dcf-${definition.key}`}
          >
            {definition.label}
          </label>
          {showUseLivePrice && props.livePrice !== undefined && (
            <button
              className="rounded-md border border-olive-border bg-olive-soft px-2 py-0.5 text-[11px] font-medium text-olive transition-colors hover:border-olive hover:bg-olive hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive disabled:cursor-not-allowed disabled:opacity-50"
              disabled={isLoadingSaved || storageBusy}
              onClick={() => {
                updateField(
                  'currentSharePriceUsd',
                  props.livePrice!.toFixed(2),
                )
                setTouched((current) =>
                  new Set(current).add('currentSharePriceUsd'),
                )
              }}
              type="button"
            >
              Use live price (${props.livePrice.toFixed(2)})
            </button>
          )}
        </div>
        <div
          className={`flex items-center rounded-md border bg-white focus-within:ring-2 ${
            error
              ? 'border-rose-400 focus-within:ring-rose-200'
              : 'border-slate-300 focus-within:border-emerald-700 focus-within:ring-emerald-200'
          }`}
        >
          <input
            aria-describedby={[
              error ? `sec-dcf-err-${definition.key}` : null,
              hasSourceDescription ? sourceId : null,
            ]
              .filter(Boolean)
              .join(' ') || undefined}
            aria-invalid={Boolean(error)}
            className="min-w-0 flex-1 rounded-l-md px-3 py-2 text-right text-sm tabular-nums outline-none"
            disabled={isLoadingSaved || storageBusy}
            id={`sec-dcf-${definition.key}`}
            inputMode="decimal"
            onChange={(event) => updateField(definition.key, event.target.value)}
            onBlur={() =>
              setTouched((current) => new Set(current).add(definition.key))
            }
            step={definition.step}
            type="number"
            value={fields[definition.key]}
          />
          <span className="shrink-0 px-2.5 text-xs text-slate-500">
            {definition.unit}
          </span>
        </div>
        {error && (
          <p
            className="mt-1 text-xs text-rose-700"
            id={`sec-dcf-err-${definition.key}`}
          >
            {error}
          </p>
        )}
        {hasSourceDescription && (
          <p
            className="mt-1 min-w-0 break-words text-xs text-slate-600"
            id={sourceId}
          >
            {sources.length > 0 ? (
              <span>
                Source{sources.length > 1 ? 's' : ''}:{' '}
                {sources.map((source, index) => {
                  const sourceUrl = safeSecFilingUrl(source.filingUrl)
                  const period =
                    'periodStart' in source
                      ? formatSecPeriodRange(
                          source.periodStart,
                          source.periodEnd,
                        )
                      : `as of ${formatSecDate(source.periodEnd)}`
                  return (
                    <span key={`${source.tag}-${source.accessionNumber}`}>
                      {index > 0 ? '; ' : ''}
                      <code className="break-words">{source.tag}</code>, {period},{' '}
                      {sourceUrl ? (
                        <a
                          className="font-medium text-emerald-800 underline"
                          href={sourceUrl}
                          rel="noreferrer"
                          target="_blank"
                        >
                          Form {source.form}, filed {formatSecDate(source.filed)}
                        </a>
                      ) : (
                        <>Form {source.form}, filed {formatSecDate(source.filed)}</>
                      )}
                    </span>
                  )
                })}
              </span>
            ) : USER_ASSUMPTION_KEYS.has(definition.key) ? (
              definition.key === 'currentSharePriceUsd' ? (
                'User input: enter a current market quote; no price feed is connected.'
              ) : (
                'User assumption: no value is supplied by SEC filings.'
              )
            ) : (
              `No SEC fact is available for this input in FY${defaults.fiscalYear}; it remains blank.`
            )}
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            {defaults.companyName} DCF valuation
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {defaults.isDynamic
              ? 'SEC annual facts pre-fill reported baselines; unsourced assumptions stay blank.'
              : 'Historical baseline pre-filled from audited Apple annual statements.'}{' '}
            <strong>FY{defaults.fiscalYear}</strong> (period ended{' '}
            {defaults.periodEndLabel}). Every input is editable.
          </p>
          {defaults.isDynamic && (
            <p className="mt-2 max-w-3xl text-xs text-slate-600">
              WACC (weighted average cost of capital) discounts UFCF (cash
              available to all capital providers). Terminal value estimates
              cash flows beyond the five-year forecast.
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className="rounded-md bg-olive px-3 py-1.5 text-sm font-medium text-white hover:bg-olive-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive disabled:cursor-not-allowed disabled:opacity-50"
            disabled={isLoadingSaved || storageBusy}
            onClick={() => void handleSaveAssumptions()}
            type="button"
          >
            Save assumptions
          </button>
          <button
            className="rounded-md border border-rule-strong px-3 py-1.5 text-sm font-medium text-ink-muted hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive disabled:cursor-not-allowed disabled:opacity-50"
            disabled={isLoadingSaved || storageBusy}
            onClick={() => void handleResetToDefaults()}
            type="button"
          >
            Reset to defaults
          </button>
        </div>
      </div>

      {isLoadingSaved && (
        <p className="text-sm text-ink-muted" role="status">
          Loading saved assumptions…
        </p>
      )}
      {savedAt && (
        <p
          className="rounded-md border border-olive-border bg-olive-soft px-3 py-2 text-sm text-olive"
          role="status"
        >
          <span className="font-semibold">Saved locally in this browser</span>
          {' · '}
          <time dateTime={savedAt}>{formatSavedAt(savedAt)}</time>
          {hasUnsavedChanges
            ? ' · Unsaved edits are only in this session.'
            : ' · These saved values override the starting assumptions.'}
          <span className="mt-1 block text-xs text-ink-muted">
            SEC filing source details below describe the reported baseline, not
            this saved override.
          </span>
        </p>
      )}
      {storageMessage && (
        <p
          className={`rounded-md p-3 text-sm ${
            storageError
              ? 'border border-brick-border bg-brick-soft text-brick'
              : 'border border-rule bg-surface-subtle text-ink-muted'
          }`}
          role={storageError ? 'alert' : 'status'}
        >
          {storageMessage}
        </p>
      )}

      {defaults.missingItems.length > 0 && (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          Some FY{defaults.fiscalYear} baseline items were unavailable or not
          meaningful in SEC EDGAR ({defaults.missingItems.join(', ')}). Enter
          those values manually below.
        </p>
      )}

      <div className="rounded-lg border border-amber-300 bg-amber-50/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-amber-950">
            Market price &amp; share count inputs
          </h3>
          <span className="rounded-full bg-amber-200 px-2.5 py-0.5 text-xs font-semibold text-amber-950">
            {defaults.isDynamic
              ? 'No quote feed; price starts blank'
              : 'User input — not live market data'}
          </span>
        </div>
        <p className="mt-1 text-xs text-amber-900">
          {defaults.isDynamic
            ? 'The share price is intentionally blank until you enter a current quote. Only SEC weighted-average diluted shares are used; cover-page shares outstanding are not a substitute.'
            : 'These starter values are editable placeholders, not live market quotes. Update them with current market data before relying on any implied valuation.'}
        </p>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          {FIELDS.filter((field) => field.group === 'market').map(renderField)}
        </div>
      </div>

      {defaults.isDynamic && !parsed.valid && (
        <p
          className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700"
          role="status"
        >
          Complete and verify the blank inputs to calculate a DCF. No valuation
          is shown while required values are missing.
        </p>
      )}

      <div className="space-y-6">
        <section>
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-600">
            Operating forecast assumptions
          </h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FIELDS.filter((field) => field.group === 'operating').map(renderField)}
          </div>
        </section>

        <section>
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-600">
            Cost of capital &amp; balance sheet bridge
          </h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FIELDS.filter((field) => field.group === 'capital').map(renderField)}
          </div>
        </section>
      </div>

      {calculation && !calculation.valid && (
        <div
          className="rounded-lg border border-rose-300 bg-rose-50 p-4 text-sm text-rose-950"
          role="alert"
        >
          {calculation.errors.map((err) => (
            <p key={err}>{err}</p>
          ))}
        </div>
      )}

      {output && (
        <div className="space-y-6 border-t border-slate-200 pt-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs text-slate-500">WACC</p>
              <p className="mt-1 text-xl font-semibold tabular-nums">
                {(output.wacc * 100).toFixed(2)}%
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Ke {(output.costOfEquity * 100).toFixed(2)}% · Kd(after-tax){' '}
                {(output.afterTaxCostOfDebt * 100).toFixed(2)}%
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs text-slate-500">Enterprise value</p>
              <p className="mt-1 text-xl font-semibold tabular-nums">
                {fmtMillions(output.enterpriseValueUsdMillions)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                TV share:{' '}
                {typeof output.terminalValueShareOfEv === 'number'
                  ? formatSecPercent(output.terminalValueShareOfEv)
                  : output.terminalValueShareOfEv}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs text-slate-500">Equity value</p>
              <p className="mt-1 text-xl font-semibold tabular-nums">
                {fmtMillions(output.equityValueUsdMillions)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                EV − {fmtMillions(output.totalDebtUsdMillions)} debt +{' '}
                {fmtMillions(output.cashAndSecuritiesUsdMillions)} cash &amp; sec.
              </p>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-4 sm:col-span-2 lg:col-span-3">
              <div className="flex flex-wrap items-baseline justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-emerald-900">
                    Implied value per diluted share
                  </p>
                  <p className="mt-1 text-3xl font-semibold tabular-nums text-emerald-950">
                    {fmtPrice(output.impliedSharePriceUsd)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-600">
                    vs. user-entered price {fmtPrice(output.currentSharePriceUsd)}
                  </p>
                  <p
                    className={`mt-1 text-lg font-semibold tabular-nums ${
                      output.upsideDownsidePercent >= 0
                        ? 'text-emerald-800'
                        : 'text-rose-700'
                    }`}
                  >
                    {output.upsideDownsidePercent >= 0 ? '+' : ''}
                    {formatSecPercent(output.upsideDownsidePercent)} implied
                    upside / (downside)
                  </p>
                </div>
              </div>
            </div>
          </div>

          <section>
            <h3 className="text-lg font-semibold text-slate-900">
              5-year unlevered free cash flow forecast (USD millions)
            </h3>
            <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                <thead className="bg-slate-50">
                  <tr className="border-b border-slate-200">
                    <th className="px-3 py-2 font-semibold" scope="col">
                      Line item
                    </th>
                    {output.forecastYears.map((yr) => (
                      <th
                        className="px-3 py-2 text-right font-semibold"
                        key={yr.fiscalYear}
                        scope="col"
                      >
                        {yr.fiscalYearLabel}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[
                    {
                      label: 'Revenue',
                      get: (y: typeof output.forecastYears[number]) =>
                        fmtMillions(y.revenueUsdMillions),
                    },
                    {
                      label: 'Operating income (EBIT)',
                      get: (y: typeof output.forecastYears[number]) =>
                        fmtMillions(y.operatingIncomeUsdMillions),
                    },
                    {
                      label: 'NOPAT',
                      get: (y: typeof output.forecastYears[number]) =>
                        fmtMillions(y.nopatUsdMillions),
                    },
                    {
                      label: 'Plus: D&A',
                      get: (y: typeof output.forecastYears[number]) =>
                        fmtMillions(y.daUsdMillions),
                    },
                    {
                      label: 'Working capital cash effect',
                      get: (y: typeof output.forecastYears[number]) =>
                        fmtMillions(y.workingCapitalCashEffectUsdMillions),
                    },
                    {
                      label: 'Less: CapEx',
                      get: (y: typeof output.forecastYears[number]) =>
                        fmtMillions(-y.capexUsdMillions),
                    },
                    {
                      label: 'Unlevered free cash flow (UFCF)',
                      bold: true,
                      get: (y: typeof output.forecastYears[number]) =>
                        fmtMillions(y.unleveredFreeCashFlowUsdMillions),
                    },
                    {
                      label: 'Discount factor',
                      get: (y: typeof output.forecastYears[number]) =>
                        y.discountFactor.toFixed(4),
                    },
                    {
                      label: 'Present value of UFCF',
                      bold: true,
                      get: (y: typeof output.forecastYears[number]) =>
                        fmtMillions(y.presentValueUsdMillions),
                    },
                  ].map((row) => (
                    <tr
                      className={`border-b border-slate-100 last:border-b-0 ${
                        row.bold ? 'bg-slate-50/70 font-semibold' : 'text-slate-700'
                      }`}
                      key={row.label}
                    >
                      <th className="px-3 py-2 text-left font-medium" scope="row">
                        {row.label}
                      </th>
                      {output.forecastYears.map((yr) => (
                        <td
                          className="px-3 py-2 text-right tabular-nums"
                          key={`${row.label}-${yr.fiscalYear}`}
                        >
                          {row.get(yr)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Terminal value ({output.forecastYears[4].fiscalYearLabel}):{' '}
              {fmtMillions(output.terminalValueUsdMillions)} · Present value:{' '}
              {fmtMillions(output.presentValueOfTerminalValueUsdMillions)} (using
              Gordon growth model).
            </p>
          </section>

          <section>
            <h3 className="text-lg font-semibold text-slate-900">
              Sensitivity table: implied share price (WACC × terminal growth)
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Rows step WACC and columns step terminal growth (g) by −1.0%, −0.5%,
              base, +0.5%, and +1.0%. Cells with g ≥ WACC show{' '}
              <span className="font-medium">Not meaningful</span>.
            </p>
            <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[560px] border-collapse text-sm">
                <thead className="bg-slate-50">
                  <tr className="border-b border-slate-200">
                    <th className="px-3 py-2 text-left font-semibold" scope="col">
                      WACC \ g
                    </th>
                    {output.sensitivity.terminalGrowthRates.map((g, idx) => (
                      <th
                        className={`px-3 py-2 text-right font-semibold ${
                          idx === 2 ? 'bg-emerald-50 text-emerald-900' : ''
                        }`}
                        key={g}
                        scope="col"
                      >
                        {(g * 100).toFixed(2)}%
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {output.sensitivity.rows.map((row, rowIdx) => (
                    <tr
                      className="border-b border-slate-100 last:border-b-0"
                      key={row.wacc}
                    >
                      <th
                        className={`px-3 py-2 text-left font-semibold ${
                          rowIdx === 2 ? 'bg-emerald-50 text-emerald-900' : 'bg-slate-50/50'
                        }`}
                        scope="row"
                      >
                        {(row.wacc * 100).toFixed(2)}%
                      </th>
                      {row.impliedSharePrices.map((val, colIdx) => {
                        const isBase = rowIdx === 2 && colIdx === 2
                        return (
                          <td
                            className={`px-3 py-2 text-right tabular-nums ${
                              isBase
                                ? 'bg-emerald-100/70 font-semibold text-emerald-950'
                                : 'text-slate-800'
                            }`}
                            key={`${rowIdx}-${colIdx}`}
                          >
                            {typeof val === 'number' ? (
                              fmtPrice(val)
                            ) : (
                              <span className="font-normal italic text-slate-500">
                                {val}
                              </span>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}

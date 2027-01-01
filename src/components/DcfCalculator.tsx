import { useState } from 'react'
import { formatFinancialAmount } from '../lib/financialFormatting'
import {
  calculateDcf,
  getDcfDefaultAssumptionFields,
  parseDcfAssumptionFields,
} from '../lib/dcf'
import type { CompanyFinancialData } from '../types/financials'
import type {
  DcfAssumptionFields,
  DcfAssumptionKey,
  DcfForecastYear,
  DcfOutput,
} from '../types/dcf'

const percentFormatter = new Intl.NumberFormat('en-US', {
  style: 'percent',
  maximumFractionDigits: 2,
})

const usdFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 2,
})

const priceFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const inputDefinitions: Array<{
  key: DcfAssumptionKey
  label: string
  unit: string
  step: string
}> = [
  { key: 'revenueGrowth', label: 'Revenue growth', unit: '%', step: '0.1' },
  { key: 'operatingMargin', label: 'Operating margin', unit: '%', step: '0.1' },
  { key: 'taxRate', label: 'Tax rate', unit: '%', step: '0.1' },
  {
    key: 'depreciationAndAmortizationPercentOfRevenue',
    label: 'D&A as a percent of revenue',
    unit: '%',
    step: '0.1',
  },
  {
    key: 'capitalExpendituresPercentOfRevenue',
    label: 'Capital expenditures as a percent of revenue',
    unit: '%',
    step: '0.1',
  },
  {
    key: 'workingCapitalInvestmentPercentOfRevenue',
    label: 'Working capital investment as a percent of revenue',
    unit: '%',
    step: '0.1',
  },
  { key: 'riskFreeRate', label: 'Risk-free rate', unit: '%', step: '0.1' },
  { key: 'beta', label: 'Beta', unit: 'x', step: '0.01' },
  { key: 'equityRiskPremium', label: 'Equity risk premium', unit: '%', step: '0.1' },
  { key: 'costOfDebt', label: 'Cost of debt', unit: '%', step: '0.1' },
  {
    key: 'marketValueOfDebtUsdMillions',
    label: 'Market value of debt for WACC weights',
    unit: 'USD millions',
    step: '1',
  },
  { key: 'terminalGrowth', label: 'Terminal growth', unit: '%', step: '0.1' },
]

function formatPercent(value: number): string {
  return percentFormatter.format(value)
}

function formatMillions(value: number): string {
  return usdFormatter.format(value)
}

function formatUsdPerShare(value: number): string {
  const amount = priceFormatter.format(Math.abs(value))
  return value < 0 ? `-$${amount}` : `$${amount}`
}

function ForecastMathTable({ output }: { output: DcfOutput }) {
  const rows: Array<{
    label: string
    value: (year: DcfForecastYear) => string
  }> = [
    { label: 'Revenue (USD millions)', value: (year) => formatMillions(year.revenueUsdMillions) },
    {
      label: 'Operating income (USD millions)',
      value: (year) => formatMillions(year.operatingIncomeUsdMillions),
    },
    {
      label: 'Tax on operating income (USD millions)',
      value: (year) => formatMillions(year.operatingTaxesUsdMillions),
    },
    { label: 'NOPAT (USD millions)', value: (year) => formatMillions(year.nopatUsdMillions) },
    {
      label: 'D&A add-back (USD millions)',
      value: (year) => formatMillions(year.depreciationAndAmortizationUsdMillions),
    },
    {
      label: 'Working capital investment (USD millions)',
      value: (year) => formatMillions(year.workingCapitalInvestmentUsdMillions),
    },
    {
      label: 'Cash effect of working capital (USD millions)',
      value: (year) => formatFinancialAmount(year.workingCapitalCashEffectUsdMillions),
    },
    {
      label: 'Capital expenditures to subtract (USD millions)',
      value: (year) => formatMillions(year.capitalExpendituresUsdMillions),
    },
    {
      label: 'Unlevered free cash flow (USD millions)',
      value: (year) => formatMillions(year.unleveredFreeCashFlowUsdMillions),
    },
    { label: 'Discount period (years)', value: (year) => String(year.period) },
    { label: 'Discount factor', value: (year) => year.discountFactor.toFixed(6) },
    {
      label: 'Present value of free cash flow (USD millions)',
      value: (year) => formatMillions(year.presentValueUsdMillions),
    },
  ]

  return (
    <div className="mt-6">
      <h3 className="text-lg font-semibold">Forecast cash flow math</h3>
      <p className="mt-1 text-sm text-slate-600">
        Cash flows are discounted as if received at each fiscal year-end.
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[1100px] border-collapse text-left text-xs sm:text-sm">
          <thead>
            <tr className="border-b border-slate-300">
              <th className="px-2 py-2 font-semibold" scope="col">Line item</th>
              {output.forecastYears.map((year) => (
                <th className="px-2 py-2 text-right font-semibold" key={year.fiscalYear} scope="col">
                  {year.fiscalYearLabel}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr className="border-b border-slate-100" key={row.label}>
                <th className="px-2 py-2 text-left font-normal text-slate-700" scope="row">
                  {row.label}
                </th>
                {output.forecastYears.map((year) => (
                  <td className="px-2 py-2 text-right tabular-nums" key={`${row.label}-${year.fiscalYear}`}>
                    {row.value(year)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function SensitivityTable({ output }: { output: DcfOutput }) {
  return (
    <div className="mt-6">
      <h3 className="text-lg font-semibold">Implied share price sensitivity</h3>
      <p className="mt-1 text-sm text-slate-600">
        Each axis uses -1%, -0.5%, base, +0.5%, and +1% around its base assumption.
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-300">
              <th className="px-3 py-2 text-left font-semibold" scope="col">WACC / terminal growth</th>
              {output.sensitivity.terminalGrowthRates.map((growth) => (
                <th className="px-3 py-2 text-right font-semibold" key={growth} scope="col">
                  {formatPercent(growth)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {output.sensitivity.rows.map((row) => (
              <tr className="border-b border-slate-100" key={row.wacc}>
                <th className="px-3 py-2 text-left font-semibold" scope="row">
                  {formatPercent(row.wacc)}
                </th>
                {row.impliedSharePrices.map((value, index) => (
                  <td className="px-3 py-2 text-right tabular-nums" key={`${row.wacc}-${index}`}>
                    {typeof value === 'number' ? formatUsdPerShare(value) : value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        Cells where terminal growth is greater than or equal to WACC show N/M.
      </p>
    </div>
  )
}

export function DcfCalculator({ company }: { company: CompanyFinancialData }) {
  const [fields, setFields] = useState<DcfAssumptionFields>({
    ...getDcfDefaultAssumptionFields(company.ticker),
  })
  const parsed = parseDcfAssumptionFields(fields)
  const calculation = parsed.valid
    ? calculateDcf(company, parsed.assumptions)
    : null
  const output = calculation?.valid ? calculation.output : null
  const calculationErrors =
    calculation && !calculation.valid ? calculation.errors : []

  function updateField(key: DcfAssumptionKey, value: string) {
    setFields((current) => ({ ...current, [key]: value }))
  }

  return (
    <section className="mt-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">DCF calculator</h2>
          <p className="mt-1 text-sm text-slate-600">
            Valuation as of the end of FY 2025. All starter inputs are illustrative assumptions.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            The market value of debt default uses FY 2025 balance-sheet debt as an editable illustrative proxy.
          </p>
        </div>
        <button
          className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          onClick={() => setFields(getDcfDefaultAssumptionFields(company.ticker))}
          type="button"
        >
          Reset default assumptions
        </button>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {inputDefinitions.map((definition) => {
          const error = parsed.valid ? undefined : parsed.fieldErrors[definition.key]
          return (
            <div key={definition.key}>
              <label className="mb-1 block text-sm font-medium text-slate-800" htmlFor={`dcf-${definition.key}`}>
                {definition.label}
              </label>
              <div className="flex items-center rounded-md border border-slate-300 bg-white focus-within:ring-2 focus-within:ring-blue-600">
                <input
                  aria-describedby={error ? `error-${definition.key}` : undefined}
                  aria-invalid={Boolean(error)}
                  className="min-w-0 flex-1 rounded-l-md px-3 py-2 text-right tabular-nums outline-none"
                  id={`dcf-${definition.key}`}
                  inputMode="decimal"
                  onChange={(event) => updateField(definition.key, event.target.value)}
                  step={definition.step}
                  type="number"
                  value={fields[definition.key]}
                />
                <span className="px-3 text-xs text-slate-500">{definition.unit}</span>
              </div>
              {error && (
                <p className="mt-1 text-sm text-red-700" id={`error-${definition.key}`}>
                  {error}
                </p>
              )}
            </div>
          )
        })}
      </div>

      {calculationErrors.length > 0 && (
        <div className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
          {calculationErrors.map((error) => <p key={error}>{error}</p>)}
        </div>
      )}

      {output && (
        <>
          <section className="mt-5 rounded-lg bg-slate-50 p-3 sm:p-4" aria-label="DCF valuation summary">
            <h3 className="font-semibold">WACC and valuation summary</h3>
            <dl className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <dt className="text-sm text-slate-500">Cost of equity</dt>
                <dd className="font-semibold tabular-nums">{formatPercent(output.costOfEquity)}</dd>
              </div>
              <div>
                <dt className="text-sm text-slate-500">After-tax cost of debt</dt>
                <dd className="font-semibold tabular-nums">{formatPercent(output.afterTaxCostOfDebt)}</dd>
              </div>
              <div>
                <dt className="text-sm text-slate-500">WACC</dt>
                <dd className="font-semibold tabular-nums">{formatPercent(output.wacc)}</dd>
              </div>
              <div>
                <dt className="text-sm text-slate-500">Market value of equity for WACC (USD millions)</dt>
                <dd className="font-semibold tabular-nums">{formatMillions(output.marketValueOfEquityUsdMillions)}</dd>
              </div>
              <div>
                <dt className="text-sm text-slate-500">Market value of debt for WACC (USD millions)</dt>
                <dd className="font-semibold tabular-nums">{formatMillions(output.marketValueOfDebtUsdMillions)}</dd>
              </div>
              <div>
                <dt className="text-sm text-slate-500">Market value weights</dt>
                <dd className="font-semibold tabular-nums">
                  Equity {formatPercent(output.equityWeight)} · Debt {formatPercent(output.debtWeight)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-slate-500">Terminal value / enterprise value</dt>
                <dd className="font-semibold tabular-nums">
                  {typeof output.terminalValuePercentOfEnterpriseValue === 'number'
                    ? formatPercent(output.terminalValuePercentOfEnterpriseValue)
                    : output.terminalValuePercentOfEnterpriseValue}
                </dd>
              </div>
            </dl>
          </section>

          <section className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Enterprise to equity value bridge">
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-sm text-slate-500">Enterprise value (USD millions)</p>
              <p className="mt-1 font-semibold tabular-nums">{formatMillions(output.enterpriseValueUsdMillions)}</p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-sm text-slate-500">Balance-sheet debt deducted (USD millions)</p>
              <p className="mt-1 font-semibold tabular-nums">{formatMillions(output.balanceSheetDebtUsdMillions)}</p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-sm text-slate-500">Cash added (USD millions)</p>
              <p className="mt-1 font-semibold tabular-nums">{formatMillions(output.cashUsdMillions)}</p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-sm text-slate-500">Equity value (USD millions)</p>
              <p className="mt-1 font-semibold tabular-nums">{formatMillions(output.equityValueUsdMillions)}</p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-sm text-slate-500">Implied value per diluted share</p>
              <p className="mt-1 font-semibold tabular-nums">{formatUsdPerShare(output.impliedSharePriceUsdPerShare)}</p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-sm text-slate-500">FY 2025 sample share price · upside / downside</p>
              <p className="mt-1 font-semibold tabular-nums">
                {formatUsdPerShare(output.sampleSharePriceUsdPerShare)} · {formatPercent(output.upsideDownsidePercent)}
              </p>
            </div>
          </section>

          <ForecastMathTable output={output} />

          <section className="mt-6 rounded-lg border border-slate-200 p-4">
            <h3 className="text-lg font-semibold">Terminal value</h3>
            <p className="mt-2 text-sm text-slate-700">
              FY 2030 UFCF × (1 + terminal growth) / (WACC - terminal growth) ={' '}
              {formatMillions(output.forecastYears[4].unleveredFreeCashFlowUsdMillions)} × (1 +{' '}
              {formatPercent(output.terminalGrowth)}) / ({formatPercent(output.wacc)} -{' '}
              {formatPercent(output.terminalGrowth)}) ={' '}
              {formatMillions(output.terminalValueUsdMillions)} USD millions.
            </p>
            <p className="mt-1 text-sm text-slate-700">
              Present value of terminal value = {formatMillions(output.terminalValueUsdMillions)} ×{' '}
              {output.terminalValueDiscountFactor.toFixed(6)} ={' '}
              {formatMillions(output.presentValueOfTerminalValueUsdMillions)} USD millions.
            </p>
          </section>

          <SensitivityTable output={output} />
        </>
      )}
    </section>
  )
}

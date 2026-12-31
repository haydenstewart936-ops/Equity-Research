import { formatFinancialAmount } from '../lib/financialFormatting'
import type {
  AnnualFinancialRatios,
  RatioResult,
} from '../lib/financialRatios'

type DisplayKind = 'percentage' | 'perShare' | 'amount' | 'multiple'

interface RatioRow {
  label: string
  kind: DisplayKind
  value: (ratios: AnnualFinancialRatios) => RatioResult
}

function formatRatioValue(value: RatioResult, kind: DisplayKind): string {
  if (typeof value !== 'number') return value

  switch (kind) {
    case 'percentage':
      return `${(value * 100).toFixed(1)}%`
    case 'perShare':
      return value < 0
        ? `-$${Math.abs(value).toFixed(2)}`
        : `$${value.toFixed(2)}`
    case 'amount':
      return formatFinancialAmount(value)
    case 'multiple':
      return `${value.toFixed(2)}x`
  }
}

interface FinancialRatiosTableProps {
  ratios: AnnualFinancialRatios[]
}

export function FinancialRatiosTable({ ratios }: FinancialRatiosTableProps) {
  const rows: RatioRow[] = [
    { label: 'Revenue growth (%)', kind: 'percentage', value: (year) => year.revenueGrowth },
    { label: 'Gross margin (%)', kind: 'percentage', value: (year) => year.grossMargin },
    { label: 'Operating margin (%)', kind: 'percentage', value: (year) => year.operatingMargin },
    { label: 'Net margin (%)', kind: 'percentage', value: (year) => year.netMargin },
    {
      label: 'Diluted EPS (USD/share)',
      kind: 'perShare',
      value: (year) => year.dilutedEpsUsdPerShare,
    },
    {
      label: 'Free cash flow (USD millions)',
      kind: 'amount',
      value: (year) => year.freeCashFlowUsdMillions,
    },
    { label: 'Debt-to-equity (x)', kind: 'multiple', value: (year) => year.debtToEquity },
    { label: 'ROE (%)', kind: 'percentage', value: (year) => year.returnOnEquity },
    { label: 'ROIC (%)', kind: 'percentage', value: (year) => year.returnOnInvestedCapital },
  ]

  return (
    <section className="mt-8 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <h2 className="text-xl font-semibold">Financial ratios</h2>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[720px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-300">
              <th className="px-3 py-3 font-semibold" scope="col">Ratio</th>
              {ratios.map((year) => (
                <th className="px-3 py-3 text-right font-semibold" key={year.fiscalYear} scope="col">
                  {year.fiscalYearLabel}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr className="border-b border-slate-100 text-slate-700" key={row.label}>
                <th className="px-3 py-2.5 text-left font-normal" scope="row">{row.label}</th>
                {ratios.map((year) => (
                  <td className="px-3 py-2.5 text-right tabular-nums" key={`${row.label}-${year.fiscalYear}`}>
                    {formatRatioValue(row.value(year), row.kind)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-slate-500">
        N/M means not meaningful. N/A means prior-year revenue data is unavailable.
      </p>
    </section>
  )
}

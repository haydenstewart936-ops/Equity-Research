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
import type {
  CompanyCompareTableData,
  MarginComparisonChartPoint,
} from '../data/companyCompare'
import { RoundedBarShape } from './SecChartParts'

interface CompanyCompareTableProps {
  table: CompanyCompareTableData
  chartData: MarginComparisonChartPoint[]
}

const MARGIN_SERIES = [
  { key: 'operatingMarginPercent', label: 'Operating margin', color: '#3F5A36' },
  { key: 'netMarginPercent', label: 'Net margin', color: '#7A8F71' },
] as const

interface MarginTooltipProps {
  active?: boolean
  payload?: ReadonlyArray<{ payload?: MarginComparisonChartPoint }>
}

function formatMarginPercent(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'Unavailable'
  return `${value.toFixed(1)}%`
}

function MarginChartTooltip({ active, payload }: MarginTooltipProps) {
  const point = payload?.[0]?.payload
  if (!active || !point) return null

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3 text-sm shadow-md">
      <p className="font-semibold text-slate-900">{point.name}</p>
      <p className="text-xs text-slate-500">{point.ticker}</p>
      <dl className="mt-2 space-y-1">
        {MARGIN_SERIES.map((series) => {
          const metricValue = point[series.key]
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
                  metricValue === null
                    ? 'italic text-slate-500'
                    : 'font-medium text-slate-900'
                }`}
              >
                {formatMarginPercent(metricValue)}
              </dd>
            </div>
          )
        })}
      </dl>
    </div>
  )
}

export function CompanyCompareTable({
  table,
  chartData,
}: CompanyCompareTableProps) {
  const hasAnyChartValue = chartData.some(
    (point) =>
      point.operatingMarginPercent !== null || point.netMarginPercent !== null,
  )
  const hasMissingChartValue = chartData.some(
    (point) =>
      point.operatingMarginPercent === null || point.netMarginPercent === null,
  )

  return (
    <div className="space-y-6">
      <div>
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead className="bg-slate-50">
              <tr className="border-b border-slate-200">
                <th className="px-3 py-2.5 font-semibold text-slate-900" scope="col">
                  Metric ({table.fiscalYearLabel})
                </th>
                {table.columns.map((company) => (
                  <th
                    className="px-3 py-2.5 text-right font-semibold text-slate-900"
                    key={company.ticker}
                    scope="col"
                  >
                    <Link
                      className="block text-blue-700 hover:text-blue-800 hover:underline"
                      to={`/companies/${company.ticker}`}
                    >
                      {company.name}
                    </Link>
                    <span className="mt-0.5 block text-xs font-normal text-slate-500">
                      {company.ticker} · {company.sector}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row) => (
                <tr
                  className="border-b border-slate-100 text-slate-800 last:border-b-0"
                  key={row.id}
                >
                  <th className="px-3 py-2.5 text-left font-medium" scope="row">
                    {row.label}
                  </th>
                  {row.cells.map((cell) => (
                    <td
                      className="px-3 py-2.5 text-right tabular-nums"
                      key={`${row.id}-${cell.ticker}`}
                    >
                      {cell.isNumeric ? (
                        cell.formattedValue
                      ) : (
                        <span className="italic text-slate-500">
                          {cell.formattedValue}
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Amounts are in USD millions with negatives in parentheses. Not
          meaningful indicates a zero or unsuitable denominator; Unavailable
          indicates missing prior-year data.
        </p>
      </div>

      {hasAnyChartValue ? (
        <figure
          aria-label={`Grouped bar chart comparing Operating margin and Net margin in ${table.fiscalYearLabel}`}
          className="rounded-lg border border-slate-200 bg-white p-4"
        >
          <div className="mb-3">
            <h2 className="text-lg font-semibold text-slate-900">
              Operating margin vs. net margin ({table.fiscalYearLabel})
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Profitability comparison across the fictional sample companies.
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
                  tickFormatter={(value: number) => `${value}%`}
                  tickLine={false}
                  width={56}
                />
                <ReferenceLine stroke="#A7ABA4" y={0} />
                <Tooltip content={<MarginChartTooltip />} />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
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
            Sample data only.
            {hasMissingChartValue
              ? ' Non-numeric margins are omitted from the chart rather than plotted as 0%.'
              : ' Click any company name in the table above to view its full statements and DCF model.'}
          </figcaption>
        </figure>
      ) : (
        <p
          className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700"
          role="status"
        >
          No numeric margin values are available to plot for {table.fiscalYearLabel}.
        </p>
      )}
    </div>
  )
}

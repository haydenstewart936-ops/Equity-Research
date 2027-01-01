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
  buildSecChartData,
  type SecDisplayUnit,
  type SecIncomeStatementChartPoint,
} from '../data/secIncomeStatement'
import { formatSecAxisTick } from '../data/secShared'
import type { SecAaplIncomeStatementResponse } from '../types/sec'
import { RoundedBarShape, SecChartTooltip } from './SecChartParts'

interface SecIncomeStatementChartProps {
  data: SecAaplIncomeStatementResponse
  unit: SecDisplayUnit
}

const SERIES = [
  { key: 'revenue', label: 'Revenue', color: '#1d4ed8' },
  { key: 'operatingIncome', label: 'Operating income', color: '#059669' },
  { key: 'netIncome', label: 'Net income', color: '#0f172a' },
] as const

export function SecIncomeStatementChart({
  data,
  unit,
}: SecIncomeStatementChartProps) {
  const chartData = buildSecChartData(data, unit)
  const hasAnyValue = chartData.some(
    (point) =>
      point.revenue !== null ||
      point.operatingIncome !== null ||
      point.netIncome !== null,
  )
  const hasMissingValue = chartData.some(
    (point) =>
      point.revenue === null ||
      point.operatingIncome === null ||
      point.netIncome === null,
  )

  if (!hasAnyValue) {
    return (
      <p
        className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700"
        role="status"
      >
        No numeric income statement values are available to plot.
      </p>
    )
  }

  return (
    <figure
      aria-label={`Grouped bar chart of annual Revenue, Operating income, and Net income in USD ${unit}`}
      className="rounded-lg border border-slate-200 bg-white p-4"
    >
      <div className="mb-3">
        <h3 className="text-lg font-semibold text-slate-900">
          Revenue vs. operating income vs. net income (USD {unit})
        </h3>
        <p className="mt-1 text-sm text-slate-600">
          Side-by-side comparison across the {chartData.length} most recent
          fiscal {chartData.length === 1 ? 'year' : 'years'}.
        </p>
      </div>

      <div className="h-80 w-full">
        <ResponsiveContainer height="100%" width="100%">
          <BarChart
            data={chartData}
            margin={{ top: 12, right: 16, left: 12, bottom: 8 }}
          >
            <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="fiscalYearLabel"
              tick={{ fill: '#334155', fontSize: 12 }}
              tickLine={false}
            />
            <YAxis
              tick={{ fill: '#475569', fontSize: 12 }}
              tickFormatter={(value: number) => formatSecAxisTick(value, unit)}
              tickLine={false}
              width={unit === 'millions' ? 88 : 72}
            />
            <ReferenceLine stroke="#94a3b8" y={0} />
            <Tooltip
              content={
                <SecChartTooltip<SecIncomeStatementChartPoint>
                  series={SERIES}
                  unit={unit}
                />
              }
            />
            <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
            {SERIES.map((series) => (
              <Bar
                dataKey={series.key}
                fill={series.color}
                key={series.key}
                maxBarSize={42}
                name={series.label}
                shape={<RoundedBarShape />}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>

      <figcaption className="mt-2 text-xs text-slate-500">
        Values match the table above in USD {unit}.
        {hasMissingValue
          ? ' Missing values are omitted from the chart rather than plotted as $0.'
          : ' Source: SEC EDGAR Form 10-K / 10-K/A filings.'}
      </figcaption>
    </figure>
  )
}

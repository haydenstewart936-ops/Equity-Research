import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Rectangle,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  buildSecChartData,
  formatScaledSecUsd,
  type SecDisplayUnit,
  type SecIncomeStatementChartPoint,
} from '../data/secIncomeStatement'
import type { SecAaplIncomeStatementResponse } from '../types/sec'

interface SecIncomeStatementChartProps {
  data: SecAaplIncomeStatementResponse
  unit: SecDisplayUnit
}

interface TooltipPayloadEntry {
  payload?: SecIncomeStatementChartPoint
}

interface ChartTooltipProps {
  active?: boolean
  payload?: TooltipPayloadEntry[]
  unit: SecDisplayUnit
}

const SERIES = [
  { key: 'revenue', label: 'Revenue', color: '#1d4ed8' },
  { key: 'operatingIncome', label: 'Operating income', color: '#059669' },
  { key: 'netIncome', label: 'Net income', color: '#0f172a' },
] as const

const axisFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0,
})

interface RoundedBarShapeProps {
  x?: number
  y?: number
  width?: number
  height?: number
  fill?: string
}

function RoundedBarShape({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
  fill,
}: RoundedBarShapeProps) {
  if (width <= 0 || height === 0) return null

  // Normalize negative bars so outer corners stay rounded away from the 0 line.
  const isNegative = height < 0
  const rectY = isNegative ? y + height : y
  const rectHeight = Math.abs(height)
  const radius: [number, number, number, number] = isNegative
    ? [0, 0, 4, 4]
    : [4, 4, 0, 0]

  return (
    <Rectangle
      fill={fill}
      height={rectHeight}
      radius={radius}
      width={width}
      x={x}
      y={rectY}
    />
  )
}

function formatAxisTick(value: number, unit: SecDisplayUnit): string {
  const suffix = unit === 'billions' ? 'B' : 'M'
  const formatted = axisFormatter.format(Math.abs(value))
  return value < 0 ? `-$${formatted}${suffix}` : `$${formatted}${suffix}`
}

function SecChartTooltip({ active, payload, unit }: ChartTooltipProps) {
  const point = payload?.[0]?.payload
  if (!active || !point) return null

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3 text-sm shadow-md">
      <p className="font-semibold text-slate-900">{point.fiscalYearLabel}</p>
      <p className="text-xs text-slate-500">Ended {point.periodEndLabel}</p>
      <dl className="mt-2 space-y-1">
        {SERIES.map((series) => {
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
                {formatScaledSecUsd(metricValue, unit)}
              </dd>
            </div>
          )
        })}
      </dl>
    </div>
  )
}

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
              tickFormatter={(value: number) => formatAxisTick(value, unit)}
              tickLine={false}
              width={unit === 'millions' ? 88 : 72}
            />
            <ReferenceLine stroke="#94a3b8" y={0} />
            <Tooltip content={<SecChartTooltip unit={unit} />} />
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

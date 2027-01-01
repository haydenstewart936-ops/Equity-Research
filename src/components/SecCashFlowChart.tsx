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
  buildSecCashFlowChartData,
  type SecCashFlowChartPoint,
} from '../data/secChartData'
import type { SecDisplayUnit } from '../data/secIncomeStatement'
import { formatSecAxisTick } from '../data/secShared'
import type { SecAaplCashFlowStatementResponse } from '../types/sec'
import { RoundedBarShape, SecChartTooltip } from './SecChartParts'

interface SecCashFlowChartProps {
  data: SecAaplCashFlowStatementResponse
  unit: SecDisplayUnit
}

const SERIES = [
  { key: 'operatingCashFlow', label: 'Operating cash flow', color: '#1d4ed8' },
  { key: 'capex', label: 'Capital expenditures', color: '#dc2626' },
  { key: 'freeCashFlow', label: 'Free cash flow', color: '#059669' },
] as const

export function SecCashFlowChart({ data, unit }: SecCashFlowChartProps) {
  const chartData = buildSecCashFlowChartData(data, unit)
  const hasAnyValue = chartData.some(
    (point) =>
      point.operatingCashFlow !== null ||
      point.capex !== null ||
      point.freeCashFlow !== null,
  )
  const hasMissingValue = chartData.some(
    (point) =>
      point.operatingCashFlow === null ||
      point.capex === null ||
      point.freeCashFlow === null,
  )

  if (!hasAnyValue) {
    return (
      <p
        className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700"
        role="status"
      >
        No numeric cash flow values are available to plot.
      </p>
    )
  }

  return (
    <figure
      aria-label={`Grouped bar chart of Operating cash flow, Capital expenditures, and Free cash flow in USD ${unit}`}
      className="rounded-lg border border-slate-200 bg-white p-4"
    >
      <div className="mb-3">
        <h3 className="text-lg font-semibold text-slate-900">
          Operating cash flow, CapEx &amp; free cash flow (USD {unit})
        </h3>
        <p className="mt-1 text-sm text-slate-600">
          Capital expenditures are plotted below zero as cash outflows; free
          cash flow equals operating cash flow plus CapEx.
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
                <SecChartTooltip<SecCashFlowChartPoint>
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
        Values match the table and snapshot above in USD {unit}.
        {hasMissingValue
          ? ' Missing values are omitted from the chart rather than plotted as $0.'
          : ' Source: SEC EDGAR Form 10-K / 10-K/A filings.'}
      </figcaption>
    </figure>
  )
}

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
  buildSecMultiCompanyBalanceSheetChartData,
  buildSecMultiCompanyCashFlowChartData,
  type SecMultiCompanyBalanceSheetChartPoint,
  type SecMultiCompanyCashFlowChartPoint,
} from '../data/secMultiCompanyCharts'
import type { SecDisplayUnit } from '../data/secIncomeStatement'
import { formatSecAxisTick } from '../data/secShared'
import type {
  SecMultiCompanyBalanceSheetResponse,
  SecMultiCompanyCashFlowResponse,
} from '../types/secMultiCompany'
import { RoundedBarShape, SecChartTooltip } from './SecChartParts'

interface SecMultiCompanyBalanceSheetChartProps {
  data: SecMultiCompanyBalanceSheetResponse
  unit: SecDisplayUnit
}

interface SecMultiCompanyCashFlowChartProps {
  data: SecMultiCompanyCashFlowResponse
  unit: SecDisplayUnit
}

const BALANCE_SHEET_SERIES = [
  {
    key: 'cashAndShortTermInvestments',
    label: 'Cash & short-term investments',
    color: '#7A8F71',
  },
  { key: 'totalDebt', label: 'Total debt', color: '#5C635E' },
] as const

const CASH_FLOW_SERIES = [
  { key: 'operatingCashFlow', label: 'Operating cash flow', color: '#3F5A36' },
  { key: 'capex', label: 'Capital expenditures', color: '#9E3A33' },
  { key: 'freeCashFlow', label: 'Free cash flow', color: '#7A8F71' },
] as const

export function SecMultiCompanyBalanceSheetChart({
  data,
  unit,
}: SecMultiCompanyBalanceSheetChartProps) {
  const chartData = buildSecMultiCompanyBalanceSheetChartData(data, unit)
  const hasAnyValue = chartData.some(
    (point) =>
      point.cashAndShortTermInvestments !== null || point.totalDebt !== null,
  )
  const hasMissingValue = chartData.some(
    (point) =>
      point.cashAndShortTermInvestments === null || point.totalDebt === null,
  )

  if (!hasAnyValue) {
    return (
      <p
        className="rounded-lg border border-rule bg-surface-subtle p-4 text-sm text-ink-muted"
        role="status"
      >
        No numeric balance sheet values are available to plot.
      </p>
    )
  }

  return (
    <figure
      aria-label={`Grouped bar chart of Cash and short-term investments vs. Total debt in USD ${unit}`}
      className="rounded-lg border border-rule bg-surface p-4"
    >
      <div className="mb-3">
        <h3 className="text-lg font-semibold text-ink">
          Cash &amp; short-term investments vs. total debt (USD {unit})
        </h3>
        <p className="mt-1 text-sm text-ink-muted">
          Cash plus short-term investments excludes noncurrent marketable
          securities, which this multi-company endpoint does not include.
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
              dataKey="fiscalYearLabel"
              tick={{ fill: '#454D47', fontSize: 12 }}
              tickLine={false}
            />
            <YAxis
              tick={{ fill: '#5C635E', fontSize: 12 }}
              tickFormatter={(value: number) => formatSecAxisTick(value, unit)}
              tickLine={false}
              width={unit === 'millions' ? 88 : 72}
            />
            <ReferenceLine stroke="#A7ABA4" y={0} />
            <Tooltip
              content={
                <SecChartTooltip<SecMultiCompanyBalanceSheetChartPoint>
                  series={BALANCE_SHEET_SERIES}
                  unit={unit}
                />
              }
            />
            <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
            {BALANCE_SHEET_SERIES.map((series) => (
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

      <figcaption className="mt-2 text-xs text-ink-subtle">
        Values match the snapshot above in USD {unit}.
        {hasMissingValue
          ? ' Missing values are omitted from the chart rather than plotted as $0.'
          : ' Source: SEC EDGAR Form 10-K / 10-K/A filings.'}
      </figcaption>
    </figure>
  )
}

export function SecMultiCompanyCashFlowChart({
  data,
  unit,
}: SecMultiCompanyCashFlowChartProps) {
  const chartData = buildSecMultiCompanyCashFlowChartData(data, unit)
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
        className="rounded-lg border border-rule bg-surface-subtle p-4 text-sm text-ink-muted"
        role="status"
      >
        No numeric cash flow values are available to plot.
      </p>
    )
  }

  return (
    <figure
      aria-label={`Grouped bar chart of Operating cash flow, Capital expenditures, and Free cash flow in USD ${unit}`}
      className="rounded-lg border border-rule bg-surface p-4"
    >
      <div className="mb-3">
        <h3 className="text-lg font-semibold text-ink">
          Operating cash flow, CapEx &amp; free cash flow (USD {unit})
        </h3>
        <p className="mt-1 text-sm text-ink-muted">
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
            <CartesianGrid
              stroke="#E4E0D5"
              strokeDasharray="3 3"
              vertical={false}
            />
            <XAxis
              dataKey="fiscalYearLabel"
              tick={{ fill: '#454D47', fontSize: 12 }}
              tickLine={false}
            />
            <YAxis
              tick={{ fill: '#5C635E', fontSize: 12 }}
              tickFormatter={(value: number) => formatSecAxisTick(value, unit)}
              tickLine={false}
              width={unit === 'millions' ? 88 : 72}
            />
            <ReferenceLine stroke="#A7ABA4" y={0} />
            <Tooltip
              content={
                <SecChartTooltip<SecMultiCompanyCashFlowChartPoint>
                  series={CASH_FLOW_SERIES}
                  unit={unit}
                />
              }
            />
            <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
            {CASH_FLOW_SERIES.map((series) => (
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

      <figcaption className="mt-2 text-xs text-ink-subtle">
        Values match the snapshot above in USD {unit}.
        {hasMissingValue
          ? ' Missing values are omitted from the chart rather than plotted as $0.'
          : ' Source: SEC EDGAR Form 10-K / 10-K/A filings.'}
      </figcaption>
    </figure>
  )
}

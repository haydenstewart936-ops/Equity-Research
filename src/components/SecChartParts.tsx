import { Rectangle } from 'recharts'
import {
  formatScaledSecUsd,
  type SecDisplayUnit,
} from '../data/secIncomeStatement'

export interface SecChartSeries<K extends string = string> {
  key: K
  label: string
  color: string
}

interface RoundedBarShapeProps {
  x?: number
  y?: number
  width?: number
  height?: number
  fill?: string
}

export function RoundedBarShape({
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
      fill={isNegative ? '#9E3A33' : fill}
      height={rectHeight}
      radius={radius}
      width={width}
      x={x}
      y={rectY}
    />
  )
}

interface SecChartTooltipProps<
  T extends { fiscalYearLabel: string; periodEndLabel: string },
> {
  active?: boolean
  payload?: ReadonlyArray<{ payload?: T }>
  series: ReadonlyArray<SecChartSeries<Extract<keyof T, string>>>
  unit: SecDisplayUnit
}

export function SecChartTooltip<
  T extends { fiscalYearLabel: string; periodEndLabel: string },
>({ active, payload, series, unit }: SecChartTooltipProps<T>) {
  const point = payload?.[0]?.payload
  if (!active || !point) return null

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3 text-sm shadow-md">
      <p className="font-semibold text-slate-900">{point.fiscalYearLabel}</p>
      <p className="text-xs text-slate-500">Ended {point.periodEndLabel}</p>
      <dl className="mt-2 space-y-1">
        {series.map((item) => {
          const rawValue = point[item.key]
          const metricValue = typeof rawValue === 'number' ? rawValue : null
          return (
            <div className="flex items-center justify-between gap-6" key={item.key}>
              <dt className="flex items-center gap-2 text-slate-700">
                <span
                  aria-hidden="true"
                  className="inline-block h-2.5 w-2.5 rounded-sm"
                  style={{ backgroundColor: item.color }}
                />
                {item.label}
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

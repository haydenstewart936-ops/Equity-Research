import { ExportCsvButton } from './ExportCsvButton'
import { SecIncomeStatementChart } from './SecIncomeStatementChart'
import {
  calculateSecMarginsAndGrowth,
  formatSecDate,
  formatSecPeriodRange,
  mapSecIncomeStatement,
  type SecDisplayUnit,
} from '../data/secIncomeStatement'
import { escapeCsvCell, sanitizeCsvFilename } from '../lib/csvExport'
import type { SecAaplIncomeStatementResponse } from '../types/sec'

interface SecIncomeStatementTableProps {
  data: SecAaplIncomeStatementResponse
  unit: SecDisplayUnit
  onUnitChange: (unit: SecDisplayUnit) => void
  exportFilenameBase?: string
}

function buildIncomeStatementCsv(
  mapped: ReturnType<typeof mapSecIncomeStatement>,
  unit: SecDisplayUnit,
): string {
  const divisor = unit === 'billions' ? 1_000_000_000 : 1_000_000
  const header = [
    `Line item (USD ${unit})`,
    ...mapped.fiscalYears.map(
      (fy) => `${fy.fiscalYearLabel} (Ended ${fy.periodEndLabel})`,
    ),
  ]

  const rows: Array<Array<string | number | null>> = [
    header,
    ...mapped.rows.map((row) => [
      row.label,
      ...row.cells.map((cell) => {
        if (cell.value === null || !Number.isFinite(cell.value)) return ''
        const scaled = Math.round((cell.value / divisor) * 100) / 100
        return scaled === 0 ? 0 : scaled
      }),
    ]),
  ]

  return rows
    .map((cells) => cells.map((cell) => escapeCsvCell(cell)).join(','))
    .join('\r\n')
}

export function SecIncomeStatementTable({
  data,
  unit,
  onUnitChange,
  exportFilenameBase,
}: SecIncomeStatementTableProps) {
  const mapped = mapSecIncomeStatement(data, unit)
  // Can be unified with src/lib/financialRatios.ts once all 3 SEC statements exist.
  const ratioRows = calculateSecMarginsAndGrowth(data)

  if (mapped.fiscalYears.length === 0) {
    return (
      <p
        className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700"
        role="status"
      >
        No annual 10-K income statement periods were returned by SEC EDGAR.
      </p>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">
              Annual income statement ({mapped.fiscalYears.length} fiscal{' '}
              {mapped.fiscalYears.length === 1 ? 'year' : 'years'})
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Values come directly from SEC Company Facts XBRL data in USD.
              Missing values are shown as <span className="font-medium">Unavailable</span>{' '}
              (never $0).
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
                onClick={() => onUnitChange('billions')}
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
                onClick={() => onUnitChange('millions')}
                type="button"
              >
                USD millions
              </button>
            </div>
            <ExportCsvButton
              filename={sanitizeCsvFilename(
                `${exportFilenameBase ?? 'income-statement'}-usd-${unit}.csv`,
              )}
              getCsv={() => buildIncomeStatementCsv(mapped, unit)}
            />
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[760px] border-collapse text-left text-sm">
            <thead className="bg-slate-50">
              <tr className="border-b border-slate-200">
                <th className="px-3 py-2.5 font-semibold text-slate-900" scope="col">
                  Line item{' '}
                  <span className="font-normal text-slate-500">
                    (USD {unit})
                  </span>
                </th>
                {mapped.fiscalYears.map((fy) => (
                  <th
                    className="px-3 py-2.5 text-right font-semibold text-slate-900"
                    key={fy.periodEnd}
                    scope="col"
                  >
                    <span className="block">{fy.fiscalYearLabel}</span>
                    <span className="mt-0.5 block text-xs font-normal text-slate-500">
                      Ended {fy.periodEndLabel}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {mapped.rows.map((row) => (
                <tr
                  className={`border-b border-slate-100 last:border-b-0 ${
                    row.isHighlight
                      ? 'bg-slate-50/70 font-semibold text-slate-900'
                      : 'text-slate-800'
                  }`}
                  key={row.id}
                >
                  <th
                    className={`px-3 py-2.5 text-left align-top ${
                      row.isHighlight ? 'font-semibold' : 'font-medium'
                    }`}
                    scope="row"
                  >
                    <span className="block">{row.label}</span>
                    <span className="mt-0.5 block text-xs font-normal text-slate-500">
                      {row.description}
                    </span>
                  </th>
                  {row.cells.map((cell) => (
                    <td
                      className="px-3 py-2.5 text-right align-top tabular-nums"
                      key={`${row.id}-${cell.periodEnd}`}
                    >
                      {cell.value === null ? (
                        <span className="font-normal italic text-slate-500">
                          {cell.formattedValue}
                        </span>
                      ) : (
                        <>
                          <span className="block">{cell.formattedValue}</span>
                          {cell.source && cell.safeFilingUrl && (
                            <a
                              className="mt-1 inline-block text-xs font-normal text-blue-700 hover:text-blue-800 hover:underline"
                              href={cell.safeFilingUrl}
                              rel="noopener noreferrer"
                              target="_blank"
                              title={`Period: ${formatSecPeriodRange(
                                cell.source.period.start,
                                cell.source.period.end,
                              )} · Filed ${formatSecDate(cell.source.filed)}`}
                            >
                              {cell.source.form} ↗
                            </a>
                          )}
                        </>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Negative amounts are shown in parentheses. Click any 10-K / 10-K/A link
          to view the filing index on sec.gov in a new tab.
        </p>
      </div>

      <section aria-labelledby="sec-margins-heading">
        <h3
          className="text-lg font-semibold text-slate-900"
          id="sec-margins-heading"
        >
          Key margins &amp; growth
        </h3>
        <p className="mt-1 text-sm text-slate-600">
          Calculated from the annual income statement values above. Missing
          inputs show <span className="font-medium">Unavailable</span>, and
          zero or negative denominators show{' '}
          <span className="font-medium">Not meaningful</span>.
        </p>
        <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[760px] border-collapse text-left text-sm">
            <thead className="bg-slate-50">
              <tr className="border-b border-slate-200">
                <th className="px-3 py-2 font-semibold text-slate-900" scope="col">
                  Metric
                </th>
                {mapped.fiscalYears.map((fy) => (
                  <th
                    className="px-3 py-2 text-right font-semibold text-slate-900"
                    key={`ratio-head-${fy.periodEnd}`}
                    scope="col"
                  >
                    {fy.fiscalYearLabel}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ratioRows.map((row) => (
                <tr
                  className="border-b border-slate-100 text-slate-800 last:border-b-0"
                  key={row.id}
                >
                  <th className="px-3 py-2 text-left align-top font-medium" scope="row">
                    <span className="block">{row.label}</span>
                    <span className="mt-0.5 block text-xs font-normal text-slate-500">
                      {row.description}
                    </span>
                  </th>
                  {row.cells.map((cell) => (
                    <td
                      className="px-3 py-2 text-right align-top tabular-nums"
                      key={`${row.id}-${cell.periodEnd}`}
                    >
                      {cell.value === null ? (
                        <span className="font-normal italic text-slate-500">
                          {cell.formattedValue}
                        </span>
                      ) : (
                        cell.formattedValue
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <SecIncomeStatementChart data={data} unit={unit} />

      {mapped.filings.length > 0 && (
        <section aria-labelledby="sec-filings-heading">
          <h3
            className="text-lg font-semibold text-slate-900"
            id="sec-filings-heading"
          >
            Source SEC filings
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            Period dates and filing links for each annual report used above.
          </p>
          <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead className="bg-slate-50">
                <tr className="border-b border-slate-200">
                  <th className="px-3 py-2 font-semibold text-slate-900" scope="col">
                    Fiscal year
                  </th>
                  <th className="px-3 py-2 font-semibold text-slate-900" scope="col">
                    Period dates
                  </th>
                  <th className="px-3 py-2 font-semibold text-slate-900" scope="col">
                    Form
                  </th>
                  <th className="px-3 py-2 font-semibold text-slate-900" scope="col">
                    Filed
                  </th>
                  <th className="px-3 py-2 font-semibold text-slate-900" scope="col">
                    Line items
                  </th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-900" scope="col">
                    Filing link
                  </th>
                </tr>
              </thead>
              <tbody>
                {mapped.filings.map((filing) => (
                  <tr
                    className="border-b border-slate-100 text-slate-700 last:border-b-0"
                    key={filing.key}
                  >
                    <td className="px-3 py-2 font-medium text-slate-900">
                      FY{filing.fiscalYear}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {filing.periodLabel}
                    </td>
                    <td className="px-3 py-2">{filing.form}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {filing.filedLabel}
                    </td>
                    <td className="px-3 py-2">
                      {filing.metrics.join(', ')}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <a
                        className="font-medium text-blue-700 hover:text-blue-800 hover:underline"
                        href={filing.filingUrl}
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        View on sec.gov ↗
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}

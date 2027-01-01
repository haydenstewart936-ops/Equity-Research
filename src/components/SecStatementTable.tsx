import { Fragment } from 'react'
import { ExportCsvButton } from './ExportCsvButton'
import type { SecDisplayUnit } from '../data/secIncomeStatement'
import type { MappedSecStatement } from '../data/secStatements'
import {
  buildStatementCsvFilename,
  mappedStatementToCsv,
} from '../lib/csvExport'

interface SecStatementTableProps {
  statement: MappedSecStatement
  unit: SecDisplayUnit
  onUnitChange: (unit: SecDisplayUnit) => void
  missingValueLabel?: string
  exportFilenameBase?: string
}

export function SecStatementTable({
  statement,
  unit,
  onUnitChange,
  missingValueLabel = 'Unavailable',
  exportFilenameBase,
}: SecStatementTableProps) {
  if (statement.fiscalYears.length === 0) {
    return (
      <p
        className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700"
        role="status"
      >
        No annual 10-K periods were returned by SEC EDGAR for this statement.
      </p>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">
              {statement.title}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {statement.subtitle} Missing values are shown as{' '}
              <span className="font-medium">{missingValueLabel}</span> (never
              $0).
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
              filename={buildStatementCsvFilename(
                statement.title,
                unit,
                exportFilenameBase,
              )}
              getCsv={() => mappedStatementToCsv(statement, unit)}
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
                {statement.fiscalYears.map((fy) => (
                  <th
                    className="px-3 py-2.5 text-right font-semibold text-slate-900"
                    key={fy.periodEnd}
                    scope="col"
                  >
                    <span className="block">{fy.fiscalYearLabel}</span>
                    <span className="mt-0.5 block text-xs font-normal text-slate-500">
                      {statement.periodEndPrefix ?? 'Ended'} {fy.periodEndLabel}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {statement.sections.map((section) => (
                <Fragment key={section.id}>
                  <tr className="border-y border-slate-200 bg-slate-100/80">
                    <th
                      className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-600"
                      colSpan={statement.fiscalYears.length + 1}
                      scope="colgroup"
                    >
                      {section.title}
                    </th>
                  </tr>
                  {section.rows.map((row) => {
                    const isTotal = row.kind === 'total'
                    const isSubtotal = row.kind === 'subtotal'

                    return (
                      <tr
                        className={`border-b border-slate-100 last:border-b-0 ${
                          isTotal
                            ? 'bg-emerald-50/40 font-semibold text-slate-900'
                            : isSubtotal
                              ? 'bg-slate-50/70 font-semibold text-slate-900'
                              : 'text-slate-800'
                        }`}
                        key={row.id}
                      >
                        <th
                          className={`px-3 py-2.5 text-left align-top ${
                            isTotal || isSubtotal ? 'font-semibold' : 'font-normal'
                          }`}
                          scope="row"
                        >
                          {row.label}
                        </th>
                        {row.cells.map((cell) => (
                          <td
                            className="px-3 py-2.5 text-right align-top tabular-nums"
                            key={`${row.id}-${cell.periodEnd}`}
                          >
                            {cell.value === null ? (
                              <span className="font-normal italic text-slate-500">
                                {missingValueLabel}
                              </span>
                            ) : (
                              <>
                                <span className="block">{cell.formattedValue}</span>
                                {cell.form && cell.safeFilingUrl && (
                                  <a
                                    className="mt-0.5 inline-block text-xs font-normal text-blue-700 hover:text-blue-800 hover:underline"
                                    href={cell.safeFilingUrl}
                                    rel="noopener noreferrer"
                                    target="_blank"
                                    title={cell.filingTitle ?? undefined}
                                  >
                                    {cell.form} ↗
                                  </a>
                                )}
                              </>
                            )}
                          </td>
                        ))}
                      </tr>
                    )
                  })}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Negative amounts and cash outflows are shown in parentheses. Click any
          10-K / 10-K/A link to view the filing index on sec.gov in a new tab.
        </p>
      </div>

      {statement.snapshot && statement.snapshot.rows.length > 0 && (
        <section aria-label={statement.snapshot.title}>
          <h3 className="text-lg font-semibold text-slate-900">
            {statement.snapshot.title}
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            {statement.snapshot.subtitle}
          </p>
          <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <thead className="bg-slate-50">
                <tr className="border-b border-slate-200">
                  <th className="px-3 py-2.5 font-semibold text-slate-900" scope="col">
                    Metric
                  </th>
                  {statement.fiscalYears.map((fy) => (
                    <th
                      className="px-3 py-2.5 text-right font-semibold text-slate-900"
                      key={`snapshot-head-${fy.periodEnd}`}
                      scope="col"
                    >
                      {fy.fiscalYearLabel}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {statement.snapshot.rows.map((row) => (
                  <tr
                    className="border-b border-slate-100 text-slate-800 last:border-b-0"
                    key={row.id}
                  >
                    <th className="px-3 py-2.5 text-left align-top font-medium" scope="row">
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
                            {missingValueLabel}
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
      )}

      {statement.filings.length > 0 && (
        <section aria-label="Source SEC filings">
          <h3 className="text-lg font-semibold text-slate-900">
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
                    Period date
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
                {statement.filings.map((filing) => (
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
                    <td
                      className="px-3 py-2 text-slate-600"
                      title={filing.metrics.join(', ')}
                    >
                      {filing.metrics.length}{' '}
                      {filing.metrics.length === 1 ? 'line item' : 'line items'}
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

import type { SecDisplayUnit } from '../data/secIncomeStatement'
import type { MappedSecStatement } from '../data/secStatements'

const FORMULA_INJECTION_PREFIXES = ['=', '+', '@', '\t', '\r'] as const

function needsFormulaGuard(value: string): boolean {
  if (value.length === 0) return false
  return FORMULA_INJECTION_PREFIXES.some((prefix) => value.startsWith(prefix))
}

export function escapeCsvCell(
  value: string | number | null | undefined,
): string {
  if (value === null || value === undefined) return ''

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return ''
    return String(value === 0 ? 0 : value)
  }

  const guarded = needsFormulaGuard(value) ? `'${value}` : value
  const needsQuoting =
    guarded.includes(',') ||
    guarded.includes('"') ||
    guarded.includes('\n') ||
    guarded.includes('\r')

  if (!needsQuoting) return guarded

  return `"${guarded.replaceAll('"', '""')}"`
}

export function sanitizeCsvFilename(rawName: string): string {
  const withoutExtension = rawName.trim().replace(/\.csv$/i, '')
  const cleaned = withoutExtension
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')

  return `${cleaned || 'statement'}.csv`
}

export function buildStatementCsvFilename(
  statementTitle: string,
  unit: SecDisplayUnit,
  filenameBase?: string,
): string {
  const base =
    filenameBase ?? statementTitle.replace(/\s*\([^)]*\)\s*$/, '').trim()
  return sanitizeCsvFilename(`${base}-usd-${unit}.csv`)
}

function scaleUsdForCsv(
  rawUsd: number | null,
  unit: SecDisplayUnit,
): number | null {
  if (rawUsd === null || !Number.isFinite(rawUsd)) return null
  const divisor = unit === 'billions' ? 1_000_000_000 : 1_000_000
  const scaled = Math.round((rawUsd / divisor) * 100) / 100
  return scaled === 0 ? 0 : scaled
}

export interface MappedStatementToCsvOptions {
  missingValueLabel?: string
}

export function mappedStatementToCsv(
  statement: MappedSecStatement,
  unit: SecDisplayUnit,
  options: MappedStatementToCsvOptions = {},
): string {
  const missingValue = options.missingValueLabel ?? ''
  const datePrefix = statement.periodEndPrefix ?? 'Ended'

  const headerRow = [
    'Section',
    `Line item (USD ${unit})`,
    ...statement.fiscalYears.map(
      (fy) => `${fy.fiscalYearLabel} (${datePrefix} ${fy.periodEndLabel})`,
    ),
  ]

  const rows: Array<Array<string | number | null>> = [headerRow]

  for (const section of statement.sections) {
    for (const row of section.rows) {
      rows.push([
        section.title,
        row.label,
        ...row.cells.map((cell) => {
          const scaled = scaleUsdForCsv(cell.value, unit)
          return scaled === null ? missingValue : scaled
        }),
      ])
    }
  }

  return rows
    .map((cells) => cells.map((cell) => escapeCsvCell(cell)).join(','))
    .join('\r\n')
}

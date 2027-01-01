import { describe, expect, it } from 'vitest'
import type { MappedSecStatement } from '../data/secStatements'
import {
  buildStatementCsvFilename,
  escapeCsvCell,
  mappedStatementToCsv,
  sanitizeCsvFilename,
} from './csvExport'

function makeSampleStatement(): MappedSecStatement {
  return {
    title: 'Cash flow statement (2 fiscal years)',
    subtitle: 'Sample subtitle.',
    periodEndPrefix: 'Ended',
    fiscalYears: [
      {
        fiscalYear: 2025,
        fiscalYearLabel: 'FY2025',
        periodEnd: '2025-09-27',
        periodEndLabel: 'Sep 27, 2025',
      },
      {
        fiscalYear: 2026,
        fiscalYearLabel: 'FY2026',
        periodEnd: '2026-09-26',
        periodEndLabel: 'Sep 26, 2026',
      },
    ],
    sections: [
      {
        id: 'operating-activities',
        title: 'Operating activities',
        rows: [
          {
            id: 'netIncome',
            label: 'Net income',
            kind: 'item',
            cells: [
              {
                fiscalYear: 2025,
                periodEnd: '2025-09-27',
                value: 112_010_000_000,
                formattedValue: '$112.01B',
                form: '10-K',
                filingTitle: null,
                safeFilingUrl: null,
              },
              {
                fiscalYear: 2026,
                periodEnd: '2026-09-26',
                value: null,
                formattedValue: 'Unavailable',
                form: null,
                filingTitle: null,
                safeFilingUrl: null,
              },
            ],
          },
        ],
      },
      {
        id: 'investing-activities',
        title: 'Investing activities',
        rows: [
          {
            id: 'propertyPlantAndEquipmentPurchases',
            label: 'Purchases of property, plant, and equipment',
            kind: 'item',
            cells: [
              {
                fiscalYear: 2025,
                periodEnd: '2025-09-27',
                value: -8_500_000_000,
                formattedValue: '($8.50B)',
                form: '10-K',
                filingTitle: null,
                safeFilingUrl: null,
              },
              {
                fiscalYear: 2026,
                periodEnd: '2026-09-26',
                value: -9_041_000_000,
                formattedValue: '($9.04B)',
                form: '10-K',
                filingTitle: null,
                safeFilingUrl: null,
              },
            ],
          },
          {
            id: 'otherInvestingActivities',
            label: 'Other "quoted"\nline',
            kind: 'item',
            cells: [
              {
                fiscalYear: 2025,
                periodEnd: '2025-09-27',
                value: 0,
                formattedValue: '$0.00B',
                form: '10-K',
                filingTitle: null,
                safeFilingUrl: null,
              },
              {
                fiscalYear: 2026,
                periodEnd: '2026-09-26',
                value: -1,
                formattedValue: '$0.00B',
                form: '10-K',
                filingTitle: null,
                safeFilingUrl: null,
              },
            ],
          },
        ],
      },
    ],
    filings: [],
  }
}

describe('escapeCsvCell', () => {
  it('escapes commas, double quotes, and newlines per RFC 4180', () => {
    expect(escapeCsvCell('Property, plant, and equipment')).toBe(
      '"Property, plant, and equipment"',
    )
    expect(escapeCsvCell('He said "hi"')).toBe('"He said ""hi"""')
    expect(escapeCsvCell('line 1\nline 2')).toBe('"line 1\nline 2"')
    expect(escapeCsvCell('plain text')).toBe('plain text')
  })

  it('guards against formula injection on untrusted text cells', () => {
    expect(escapeCsvCell('=SUM(A1:A5)')).toBe("'=SUM(A1:A5)")
    expect(escapeCsvCell('+1+2')).toBe("'+1+2")
    expect(escapeCsvCell('@SUM(A1)')).toBe("'@SUM(A1)")
    expect(escapeCsvCell('\tcmd')).toBe("'\tcmd")
    expect(escapeCsvCell('\rcmd')).toBe('"\'\rcmd"')
    expect(escapeCsvCell('=1,2')).toBe('"\'=1,2"')
  })

  it('keeps real negative numbers usable as numeric values and blanks null/non-finite', () => {
    expect(escapeCsvCell(-9041)).toBe('-9041')
    expect(escapeCsvCell(-9.04)).toBe('-9.04')
    expect(escapeCsvCell(0)).toBe('0')
    expect(escapeCsvCell(-0)).toBe('0')
    expect(escapeCsvCell(null)).toBe('')
    expect(escapeCsvCell(undefined)).toBe('')
    expect(escapeCsvCell(Number.NaN)).toBe('')
    expect(escapeCsvCell(Number.POSITIVE_INFINITY)).toBe('')
  })
})

describe('sanitizeCsvFilename and buildStatementCsvFilename', () => {
  it('sanitizes filenames cleanly and prevents path traversal or duplicate extensions', () => {
    expect(sanitizeCsvFilename('AAPL-balance-sheet.csv')).toBe(
      'AAPL-balance-sheet.csv',
    )
    expect(sanitizeCsvFilename('../../../etc/passwd')).toBe('etc-passwd.csv')
    expect(sanitizeCsvFilename('MSFT cash flow / Q4:2026?.CSV')).toBe(
      'MSFT-cash-flow-Q4-2026.csv',
    )
    expect(sanitizeCsvFilename('   ')).toBe('statement.csv')
    expect(
      buildStatementCsvFilename('Balance sheet (5 fiscal years)', 'millions'),
    ).toBe('Balance-sheet-usd-millions.csv')
  })
})

describe('mappedStatementToCsv', () => {
  it('exports headers, section column, numeric negative values, blank nulls, and exact row count', () => {
    const csv = mappedStatementToCsv(makeSampleStatement(), 'millions')
    const lines = csv.split('\r\n')

    // 1 header + 1 operating row + 2 investing rows = 4 logical rows
    expect(lines).toHaveLength(4)
    expect(lines[0]).toBe(
      'Section,Line item (USD millions),"FY2025 (Ended Sep 27, 2025)","FY2026 (Ended Sep 26, 2026)"',
    )
    expect(lines[1]).toBe('Operating activities,Net income,112010,')
    expect(lines[2]).toBe(
      'Investing activities,"Purchases of property, plant, and equipment",-8500,-9041',
    )
    expect(lines[3]).toBe(
      'Investing activities,"Other ""quoted""\nline",0,0',
    )
  })

  it('supports billions scaling and optional Unavailable label for null cells', () => {
    const csv = mappedStatementToCsv(makeSampleStatement(), 'billions', {
      missingValueLabel: 'Unavailable',
    })
    const lines = csv.split('\r\n')

    expect(lines).toHaveLength(4)
    expect(lines[0]).toContain('Line item (USD billions)')
    expect(lines[1]).toBe('Operating activities,Net income,112.01,Unavailable')
    expect(lines[2]).toBe(
      'Investing activities,"Purchases of property, plant, and equipment",-8.5,-9.04',
    )
  })
})

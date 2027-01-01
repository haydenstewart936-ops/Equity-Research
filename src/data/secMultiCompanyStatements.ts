import {
  formatSecDate,
  formatSecPeriodRange,
  formatSecUsd,
  safeSecFilingUrl,
  type SecDisplayUnit,
  type SecFilingLink,
} from './secIncomeStatement'
import { sortRecentYears, sumOrNull } from './secShared'
import type {
  MappedSecStatement,
  SecSnapshotCell,
  SecStatementDisplayRow,
  SecStatementRowKind,
  SecStatementSnapshot,
  SecStatementSection,
} from './secStatements'
import type {
  SecMultiCompanyAnnualBalanceSheet,
  SecMultiCompanyAnnualCashFlow,
  SecMultiCompanyBalanceSheetResponse,
  SecMultiCompanyCashFlowResponse,
  SecMultiCompanyDebtComponent,
  SecMultiCompanyInstantSource,
  SecMultiCompanyInstantValue,
  SecMultiCompanySource,
  SecMultiCompanyValue,
} from '../types/secMultiCompany'

type StatementSource = SecMultiCompanySource | SecMultiCompanyInstantSource
type StatementValue = SecMultiCompanyValue | SecMultiCompanyInstantValue

interface RowDefinition<T> {
  id: string
  label: string
  kind?: SecStatementRowKind
  value: (year: T) => StatementValue
}

interface SectionDefinition<T> {
  id: string
  title: string
  rows: RowDefinition<T>[]
}

function sourcePeriodLabel(source: StatementSource): string {
  if ('periodStart' in source) {
    return formatSecPeriodRange(source.periodStart, source.periodEnd)
  }
  return `As of ${formatSecDate(source.periodEnd)}`
}

function sourcePeriodKey(source: StatementSource): string {
  if ('periodStart' in source) {
    return `${source.periodStart}-${source.periodEnd}`
  }
  return `as-of-${source.periodEnd}`
}

function recordFiling(
  filings: Map<string, SecFilingLink>,
  fiscalYear: number,
  source: StatementSource,
  metricLabel: string,
  safeUrl: string,
): void {
  const key = `${source.accessionNumber}:${sourcePeriodKey(source)}`
  const existing = filings.get(key)
  if (existing) {
    if (!existing.metrics.includes(metricLabel)) {
      existing.metrics.push(metricLabel)
    }
    return
  }

  filings.set(key, {
    key,
    fiscalYear,
    periodLabel: sourcePeriodLabel(source),
    form: source.form,
    filed: source.filed,
    filedLabel: formatSecDate(source.filed),
    accessionNumber: source.accessionNumber,
    filingUrl: safeUrl,
    metrics: [metricLabel],
  })
}

function mapCell(
  fiscalYear: number,
  periodEnd: string,
  metric: StatementValue,
  metricLabel: string,
  unit: SecDisplayUnit,
  filings: Map<string, SecFilingLink>,
) {
  const source = metric.source
  const safeFilingUrl = safeSecFilingUrl(source?.filingUrl)

  if (source && safeFilingUrl) {
    recordFiling(filings, fiscalYear, source, metricLabel, safeFilingUrl)
  }

  return {
    fiscalYear,
    periodEnd,
    value: metric.value,
    formattedValue: formatSecUsd(metric.value, unit),
    form: source?.form ?? null,
    filingTitle: source
      ? `${source.tag} · ${sourcePeriodLabel(source)} · Filed ${formatSecDate(source.filed)}`
      : null,
    safeFilingUrl,
  }
}

function mapRows<T extends { fiscalYear: number; periodEnd: string }>(
  years: T[],
  definitions: RowDefinition<T>[],
  unit: SecDisplayUnit,
  filings: Map<string, SecFilingLink>,
): SecStatementDisplayRow[] {
  return definitions.map((definition) => ({
    id: definition.id,
    label: definition.label,
    kind: definition.kind ?? 'item',
    cells: years.map((year) =>
      mapCell(
        year.fiscalYear,
        year.periodEnd,
        definition.value(year),
        definition.label,
        unit,
        filings,
      ),
    ),
  }))
}

function mapSections<T extends { fiscalYear: number; periodEnd: string }>(
  years: T[],
  definitions: SectionDefinition<T>[],
  unit: SecDisplayUnit,
  filings: Map<string, SecFilingLink>,
): SecStatementSection[] {
  return definitions.map((definition) => ({
    id: definition.id,
    title: definition.title,
    rows: mapRows(years, definition.rows, unit, filings),
  }))
}

function mapFiscalYears<T extends { fiscalYear: number; periodEnd: string }>(
  years: T[],
): MappedSecStatement['fiscalYears'] {
  return years.map((year) => ({
    fiscalYear: year.fiscalYear,
    fiscalYearLabel: `FY${year.fiscalYear}`,
    periodEnd: year.periodEnd,
    periodEndLabel: formatSecDate(year.periodEnd),
  }))
}

const BALANCE_SHEET_SECTIONS: SectionDefinition<SecMultiCompanyAnnualBalanceSheet>[] =
  [
    {
      id: 'current-assets',
      title: 'Current assets',
      rows: [
        {
          id: 'cash-and-cash-equivalents',
          label: 'Cash and cash equivalents',
          value: (year) => year.cashAndCashEquivalents,
        },
        {
          id: 'short-term-investments',
          label: 'Short-term investments',
          value: (year) => year.shortTermInvestments,
        },
        {
          id: 'accounts-receivable',
          label: 'Accounts receivable',
          value: (year) => year.accountsReceivable,
        },
        {
          id: 'inventory',
          label: 'Inventory',
          value: (year) => year.inventory,
        },
        {
          id: 'total-current-assets',
          label: 'Total current assets',
          kind: 'subtotal',
          value: (year) => year.totalCurrentAssets,
        },
      ],
    },
    {
      id: 'noncurrent-assets',
      title: 'Noncurrent assets',
      rows: [
        {
          id: 'property-plant-and-equipment',
          label: 'Property, plant, and equipment',
          value: (year) => year.propertyPlantAndEquipment,
        },
        {
          id: 'goodwill',
          label: 'Goodwill',
          value: (year) => year.goodwill,
        },
        {
          id: 'intangible-assets',
          label: 'Intangible assets',
          value: (year) => year.intangibleAssets,
        },
      ],
    },
    {
      id: 'assets-summary',
      title: 'Assets summary',
      rows: [
        {
          id: 'total-assets',
          label: 'Total assets',
          kind: 'total',
          value: (year) => year.totalAssets,
        },
      ],
    },
    {
      id: 'current-liabilities',
      title: 'Current liabilities',
      rows: [
        {
          id: 'accounts-payable',
          label: 'Accounts payable',
          value: (year) => year.accountsPayable,
        },
        {
          id: 'short-term-debt',
          label: 'Short-term debt',
          kind: 'subtotal',
          value: (year) => year.shortTermDebt,
        },
        {
          id: 'total-current-liabilities',
          label: 'Total current liabilities',
          kind: 'subtotal',
          value: (year) => year.totalCurrentLiabilities,
        },
      ],
    },
    {
      id: 'noncurrent-liabilities',
      title: 'Noncurrent liabilities',
      rows: [
        {
          id: 'long-term-debt',
          label: 'Long-term debt',
          value: (year) => year.longTermDebt,
        },
        {
          id: 'total-liabilities',
          label: 'Total liabilities',
          kind: 'total',
          value: (year) => year.totalLiabilities,
        },
      ],
    },
    {
      id: 'equity',
      title: "Shareholders' equity",
      rows: [
        {
          id: 'total-shareholders-equity',
          label: "Total shareholders' equity",
          kind: 'total',
          value: (year) => year.totalShareholdersEquity,
        },
      ],
    },
  ]

const CASH_FLOW_SECTIONS: SectionDefinition<SecMultiCompanyAnnualCashFlow>[] = [
  {
    id: 'operating-activities',
    title: 'Operating activities',
    rows: [
      {
        id: 'net-income',
        label: 'Net income',
        value: (year) => year.netIncome,
      },
      {
        id: 'depreciation-and-amortization',
        label: 'Depreciation and amortization',
        value: (year) => year.depreciationAndAmortization,
      },
      {
        id: 'share-based-compensation',
        label: 'Share-based compensation',
        value: (year) => year.shareBasedCompensation,
      },
      {
        id: 'operating-cash-flow',
        label: 'Operating cash flow',
        kind: 'subtotal',
        value: (year) => year.operatingCashFlow,
      },
    ],
  },
  {
    id: 'investing-activities',
    title: 'Investing activities',
    rows: [
      {
        id: 'capital-expenditures',
        label: 'Capital expenditures',
        value: (year) => year.capitalExpenditures,
      },
      {
        id: 'investing-cash-flow',
        label: 'Investing cash flow',
        kind: 'subtotal',
        value: (year) => year.investingCashFlow,
      },
    ],
  },
  {
    id: 'financing-activities',
    title: 'Financing activities',
    rows: [
      {
        id: 'dividends-paid',
        label: 'Dividends paid',
        value: (year) => year.dividendsPaid,
      },
      {
        id: 'share-repurchases',
        label: 'Share repurchases',
        value: (year) => year.shareRepurchases,
      },
      {
        id: 'financing-cash-flow',
        label: 'Financing cash flow',
        kind: 'subtotal',
        value: (year) => year.financingCashFlow,
      },
    ],
  },
  {
    id: 'cash-summary',
    title: 'Cash summary',
    rows: [
      {
        id: 'net-change-in-cash',
        label: 'Net change in cash',
        kind: 'total',
        value: (year) => year.netChangeInCash,
      },
    ],
  },
]

const DEBT_COMPONENT_LABELS: Record<
  SecMultiCompanyDebtComponent['name'],
  string
> = {
  shortTermBorrowings: 'Short-term borrowings',
  debtCurrentIncludingLeases: 'Current debt and lease obligations',
  longTermDebtCurrent: 'Current maturities of long-term debt',
  commercialPaper: 'Commercial paper',
  longTermDebtNoncurrent: 'Long-term debt, noncurrent',
  longTermDebtTotal: 'Reported long-term debt total',
  currentPortionDeduction: 'Current portion deducted from long-term debt',
}

type DebtGroup = 'shortTermDebt' | 'longTermDebt'

interface DebtComponentDefinition {
  group: DebtGroup
  name: SecMultiCompanyDebtComponent['name']
  tag: string
}

function debtComponentRows(
  years: SecMultiCompanyAnnualBalanceSheet[],
  unit: SecDisplayUnit,
  filings: Map<string, SecFilingLink>,
): SecStatementDisplayRow[] {
  const definitions = new Map<string, DebtComponentDefinition>()

  for (const year of years) {
    for (const group of ['shortTermDebt', 'longTermDebt'] as const) {
      for (const component of year[group].components) {
        const key = `${group}:${component.name}:${component.source.tag}`
        definitions.set(key, {
          group,
          name: component.name,
          tag: component.source.tag,
        })
      }
    }
  }

  return [...definitions.entries()].map(([id, definition]) => {
    const label = `${definition.group === 'shortTermDebt' ? 'Short-term' : 'Long-term'} debt detail: ${DEBT_COMPONENT_LABELS[definition.name]} (${definition.tag})`
    return {
      id,
      label,
      kind: 'item',
      cells: years.map((year) => {
        const component = year[definition.group].components.find(
          (candidate) =>
            candidate.name === definition.name &&
            candidate.source.tag === definition.tag,
        )
        const metric: SecMultiCompanyInstantValue = component
          ? {
              value: component.value,
              unit: 'USD',
              source: component.source,
            }
          : { value: null, unit: null, source: null }
        return mapCell(
          year.fiscalYear,
          year.periodEnd,
          metric,
          label,
          unit,
          filings,
        )
      }),
    }
  })
}

function sortedFilings(
  filings: Map<string, SecFilingLink>,
): SecFilingLink[] {
  return [...filings.values()].sort(
    (left, right) =>
      right.fiscalYear - left.fiscalYear ||
      right.filed.localeCompare(left.filed) ||
      left.periodLabel.localeCompare(right.periodLabel) ||
      left.accessionNumber.localeCompare(right.accessionNumber),
  )
}

function unavailableSnapshotCell(
  fiscalYear: number,
  periodEnd: string,
): SecSnapshotCell {
  return {
    fiscalYear,
    periodEnd,
    value: null,
    formattedValue: 'Unavailable',
  }
}

function finiteSumOrNull(
  values: ReadonlyArray<number | null | undefined>,
): number | null {
  const total = sumOrNull(values)
  return total !== null && Number.isFinite(total) ? total : null
}

function calculateSecMultiCompanyBalanceSheetSnapshot(
  response: SecMultiCompanyBalanceSheetResponse,
  unit: SecDisplayUnit,
): SecStatementSnapshot {
  const years = sortRecentYears(response.years)
  const currentRatioCells = years.map((year) => {
    const currentAssets = year.totalCurrentAssets.value
    const currentLiabilities = year.totalCurrentLiabilities.value
    if (
      currentAssets === null ||
      currentLiabilities === null ||
      !Number.isFinite(currentAssets) ||
      !Number.isFinite(currentLiabilities)
    ) {
      return unavailableSnapshotCell(year.fiscalYear, year.periodEnd)
    }

    if (currentLiabilities <= 0) {
      return {
        fiscalYear: year.fiscalYear,
        periodEnd: year.periodEnd,
        value: null,
        formattedValue: 'Not meaningful',
      }
    }

    const currentRatio = currentAssets / currentLiabilities
    if (!Number.isFinite(currentRatio)) {
      return unavailableSnapshotCell(year.fiscalYear, year.periodEnd)
    }

    return {
      fiscalYear: year.fiscalYear,
      periodEnd: year.periodEnd,
      value: currentRatio,
      formattedValue: `${currentRatio.toFixed(2)}x`,
    }
  })

  const totalDebtForYear = (year: SecMultiCompanyAnnualBalanceSheet) =>
    finiteSumOrNull([year.shortTermDebt.value, year.longTermDebt.value])
  const totalDebtCells = years.map((year) => {
    const totalDebt = totalDebtForYear(year)
    return {
      fiscalYear: year.fiscalYear,
      periodEnd: year.periodEnd,
      value: totalDebt,
      formattedValue: formatSecUsd(totalDebt, unit),
    }
  })
  const netCashCells = years.map((year) => {
    const totalDebt = totalDebtForYear(year)
    const netCash = finiteSumOrNull([
      year.cashAndCashEquivalents.value,
      year.shortTermInvestments.value,
      totalDebt === null ? null : -totalDebt,
    ])
    return {
      fiscalYear: year.fiscalYear,
      periodEnd: year.periodEnd,
      value: netCash,
      formattedValue: formatSecUsd(netCash, unit),
    }
  })

  return {
    title: 'Balance sheet snapshot',
    subtitle:
      'Net cash / (net debt) uses cash and short-term investments only; noncurrent marketable securities are not included in this multi-company endpoint.',
    rows: [
      {
        id: 'currentRatio',
        label: 'Current ratio',
        description:
          'Total current assets divided by total current liabilities. Zero or negative current liabilities are not meaningful.',
        cells: currentRatioCells,
      },
      {
        id: 'totalDebt',
        label: `Total debt (USD ${unit})`,
        description:
          'Short-term debt plus long-term debt. Unavailable if either amount is missing.',
        cells: totalDebtCells,
      },
      {
        id: 'netCashOrDebt',
        label: `Net cash / (net debt) (USD ${unit})`,
        description:
          'Cash and cash equivalents plus short-term investments minus total debt; excludes noncurrent marketable securities.',
        cells: netCashCells,
      },
    ],
  }
}

function calculateSecMultiCompanyCashFlowSnapshot(
  response: SecMultiCompanyCashFlowResponse,
  unit: SecDisplayUnit,
): SecStatementSnapshot {
  const years = sortRecentYears(response.years)
  return {
    title: 'Cash flow snapshot',
    subtitle:
      'Free cash flow equals operating cash flow plus capital expenditures, which are already reported as a negative outflow.',
    rows: [
      {
        id: 'freeCashFlow',
        label: `Free cash flow (USD ${unit})`,
        description:
          'Operating cash flow + capital expenditures (negative outflow).',
        cells: years.map((year) => {
          const freeCashFlow = finiteSumOrNull([
            year.operatingCashFlow.value,
            year.capitalExpenditures.value,
          ])
          return {
            fiscalYear: year.fiscalYear,
            periodEnd: year.periodEnd,
            value: freeCashFlow,
            formattedValue: formatSecUsd(freeCashFlow, unit),
          }
        }),
      },
    ],
  }
}

export function mapSecMultiCompanyBalanceSheet(
  response: SecMultiCompanyBalanceSheetResponse,
  unit: SecDisplayUnit = 'millions',
): MappedSecStatement {
  const years = sortRecentYears(response.years)
  const filings = new Map<string, SecFilingLink>()
  const sections = mapSections(
    years,
    BALANCE_SHEET_SECTIONS,
    unit,
    filings,
  )
  const debtRows = debtComponentRows(years, unit, filings)

  if (debtRows.length > 0) {
    sections.push({
      id: 'debt-components',
      title: 'Debt components (details included in totals above; do not add again)',
      rows: debtRows,
    })
  }

  return {
    title: `Annual balance sheet (${years.length} fiscal ${years.length === 1 ? 'year' : 'years'})`,
    subtitle:
      'Point-in-time balance sheet values from annual SEC filings. Debt component rows provide source detail and are already included in the debt totals above.',
    fiscalYears: mapFiscalYears(years),
    periodEndPrefix: 'As of',
    sections,
    snapshot: calculateSecMultiCompanyBalanceSheetSnapshot(response, unit),
    filings: sortedFilings(filings),
  }
}

export function mapSecMultiCompanyCashFlow(
  response: SecMultiCompanyCashFlowResponse,
  unit: SecDisplayUnit = 'millions',
): MappedSecStatement {
  const years = sortRecentYears(response.years)
  const filings = new Map<string, SecFilingLink>()

  return {
    title: `Annual cash flow statement (${years.length} fiscal ${years.length === 1 ? 'year' : 'years'})`,
    subtitle:
      'Cash flows over each annual reporting period from SEC filings. Outflows are shown as negative amounts.',
    fiscalYears: mapFiscalYears(years),
    periodEndPrefix: 'Ended',
    sections: mapSections(years, CASH_FLOW_SECTIONS, unit, filings),
    snapshot: calculateSecMultiCompanyCashFlowSnapshot(response, unit),
    filings: sortedFilings(filings),
  }
}

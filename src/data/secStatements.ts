import {
  fetchSecJson,
  formatSecDate,
  formatSecPeriodRange,
  formatSecUsd,
  isNonEmptyString,
  isPlainObject,
  isValidSecSource,
  safeSecFilingUrl,
  type FetchSecOptions,
  type SecDisplayUnit,
  type SecFilingLink,
} from './secIncomeStatement'
import type {
  SecAaplBalanceSheetResponse,
  SecAaplCashFlowStatementResponse,
  SecAnnualBalanceSheet,
  SecAnnualCashFlowStatement,
  SecBalanceSheetSource,
  SecBalanceSheetValue,
  SecCashFlowStatementSource,
  SecCashFlowStatementValue,
} from '../types/sec'

type BalanceSheetMetricKey = Exclude<
  keyof SecAnnualBalanceSheet,
  'fiscalYear' | 'periodEnd'
>

type CashFlowMetricKey = Exclude<
  keyof SecAnnualCashFlowStatement,
  'fiscalYear' | 'periodEnd'
>

export type SecStatementRowKind = 'item' | 'subtotal' | 'total'

export interface SecStatementCell {
  fiscalYear: number
  periodEnd: string
  value: number | null
  formattedValue: string
  form: '10-K' | '10-K/A' | null
  filingTitle: string | null
  safeFilingUrl: string | null
}

export interface SecStatementDisplayRow {
  id: string
  label: string
  kind: SecStatementRowKind
  cells: SecStatementCell[]
}

export interface SecStatementSection {
  id: string
  title: string
  rows: SecStatementDisplayRow[]
}

export interface SecSnapshotCell {
  fiscalYear: number
  periodEnd: string
  value: number | null
  formattedValue: string
}

export interface SecSnapshotRow {
  id: string
  label: string
  description: string
  cells: SecSnapshotCell[]
}

export interface SecStatementSnapshot {
  title: string
  subtitle: string
  rows: SecSnapshotRow[]
}

export interface MappedSecStatement {
  title: string
  subtitle: string
  fiscalYears: Array<{
    fiscalYear: number
    fiscalYearLabel: string
    periodEnd: string
    periodEndLabel: string
  }>
  sections: SecStatementSection[]
  snapshot?: SecStatementSnapshot
  filings: SecFilingLink[]
}

interface MetricDefinition<K extends string> {
  key: K
  label: string
  kind?: SecStatementRowKind
}

interface SectionDefinition<K extends string> {
  id: string
  title: string
  rows: ReadonlyArray<MetricDefinition<K>>
}

const BALANCE_SHEET_SECTIONS: ReadonlyArray<
  SectionDefinition<BalanceSheetMetricKey>
> = [
  {
    id: 'current-assets',
    title: 'Current assets',
    rows: [
      { key: 'cashAndCashEquivalents', label: 'Cash and cash equivalents' },
      { key: 'currentMarketableSecurities', label: 'Marketable securities' },
      { key: 'accountsReceivable', label: 'Accounts receivable, net' },
      { key: 'vendorNontradeReceivables', label: 'Vendor non-trade receivables' },
      { key: 'inventory', label: 'Inventories' },
      { key: 'otherCurrentAssets', label: 'Other current assets' },
      { key: 'totalCurrentAssets', label: 'Total current assets', kind: 'subtotal' },
    ],
  },
  {
    id: 'noncurrent-assets',
    title: 'Noncurrent assets',
    rows: [
      { key: 'noncurrentMarketableSecurities', label: 'Marketable securities' },
      { key: 'propertyPlantAndEquipment', label: 'Property, plant, and equipment, net' },
      { key: 'noncurrentIntangibleAssets', label: 'Intangible assets, net' },
      { key: 'otherNoncurrentAssets', label: 'Other noncurrent assets' },
      { key: 'totalNoncurrentAssets', label: 'Total noncurrent assets', kind: 'subtotal' },
    ],
  },
  {
    id: 'total-assets',
    title: 'Assets summary',
    rows: [{ key: 'totalAssets', label: 'Total assets', kind: 'total' }],
  },
  {
    id: 'current-liabilities',
    title: 'Current liabilities',
    rows: [
      { key: 'accountsPayable', label: 'Accounts payable' },
      { key: 'otherCurrentLiabilities', label: 'Other current liabilities' },
      { key: 'deferredRevenue', label: 'Deferred revenue' },
      { key: 'commercialPaper', label: 'Commercial paper' },
      { key: 'currentTermDebt', label: 'Term debt (current)' },
      { key: 'totalCurrentLiabilities', label: 'Total current liabilities', kind: 'subtotal' },
    ],
  },
  {
    id: 'noncurrent-liabilities',
    title: 'Noncurrent liabilities',
    rows: [
      { key: 'noncurrentTermDebt', label: 'Term debt (noncurrent)' },
      { key: 'otherNoncurrentLiabilities', label: 'Other noncurrent liabilities' },
      {
        key: 'totalNoncurrentLiabilities',
        label: 'Total noncurrent liabilities',
        kind: 'subtotal',
      },
    ],
  },
  {
    id: 'total-liabilities',
    title: 'Liabilities summary',
    rows: [{ key: 'totalLiabilities', label: 'Total liabilities', kind: 'total' }],
  },
  {
    id: 'equity',
    title: "Shareholders' equity",
    rows: [
      {
        key: 'commonStockAndAdditionalPaidInCapital',
        label: 'Common stock and additional paid-in capital',
      },
      { key: 'retainedEarnings', label: 'Retained earnings / (accumulated deficit)' },
      {
        key: 'accumulatedOtherComprehensiveIncomeLoss',
        label: 'Accumulated other comprehensive income / (loss)',
      },
      {
        key: 'totalShareholdersEquity',
        label: "Total shareholders' equity",
        kind: 'subtotal',
      },
    ],
  },
  {
    id: 'liabilities-and-equity',
    title: 'Total check',
    rows: [
      {
        key: 'totalLiabilitiesAndStockholdersEquity',
        label: "Total liabilities and shareholders' equity",
        kind: 'total',
      },
    ],
  },
]

const CASH_FLOW_SECTIONS: ReadonlyArray<SectionDefinition<CashFlowMetricKey>> = [
  {
    id: 'operating-activities',
    title: 'Operating activities',
    rows: [
      { key: 'netIncome', label: 'Net income' },
      { key: 'depreciationAndAmortization', label: 'Depreciation and amortization' },
      { key: 'shareBasedCompensation', label: 'Share-based compensation expense' },
      { key: 'otherNoncashAdjustments', label: 'Other non-cash adjustments' },
      { key: 'accountsReceivableChange', label: 'Change in accounts receivable' },
      {
        key: 'vendorNontradeReceivablesChange',
        label: 'Change in vendor non-trade receivables',
      },
      { key: 'inventoryChange', label: 'Change in inventories' },
      { key: 'otherOperatingAssetsChange', label: 'Change in other operating assets' },
      { key: 'accountsPayableChange', label: 'Change in accounts payable' },
      {
        key: 'otherOperatingLiabilitiesChange',
        label: 'Change in other operating liabilities',
      },
      {
        key: 'netCashFromOperatingActivities',
        label: 'Net cash from operating activities',
        kind: 'subtotal',
      },
    ],
  },
  {
    id: 'investing-activities',
    title: 'Investing activities',
    rows: [
      {
        key: 'marketableSecuritiesPurchases',
        label: 'Purchases of marketable securities',
      },
      {
        key: 'marketableSecuritiesMaturities',
        label: 'Proceeds from maturities of marketable securities',
      },
      {
        key: 'marketableSecuritiesSales',
        label: 'Proceeds from sales of marketable securities',
      },
      {
        key: 'propertyPlantAndEquipmentPurchases',
        label: 'Purchases of property, plant, and equipment',
      },
      { key: 'otherInvestingActivities', label: 'Other investing activities' },
      {
        key: 'netCashFromInvestingActivities',
        label: 'Net cash from investing activities',
        kind: 'subtotal',
      },
    ],
  },
  {
    id: 'financing-activities',
    title: 'Financing activities',
    rows: [
      {
        key: 'taxWithholdingPaymentsForEquityAwards',
        label: 'Tax withholding payments for equity awards',
      },
      { key: 'dividendsPaid', label: 'Payments for dividends and dividend equivalents' },
      { key: 'shareRepurchases', label: 'Repurchases of common stock' },
      { key: 'proceedsFromLongTermDebt', label: 'Proceeds from issuance of term debt' },
      { key: 'repaymentsOfLongTermDebt', label: 'Repayments of term debt' },
      {
        key: 'shortTermDebtNetChangeMoreThanThreeMonths',
        label: 'Commercial paper (> 3 months), net',
      },
      {
        key: 'shortTermDebtNetChangeThreeMonthsOrLess',
        label: 'Commercial paper (≤ 3 months), net',
      },
      { key: 'otherFinancingActivities', label: 'Other financing activities' },
      {
        key: 'netCashFromFinancingActivities',
        label: 'Net cash from financing activities',
        kind: 'subtotal',
      },
    ],
  },
  {
    id: 'net-change-in-cash',
    title: 'Cash summary',
    rows: [
      {
        key: 'netChangeInCash',
        label: 'Net change in cash and cash equivalents',
        kind: 'total',
      },
    ],
  },
]

const BALANCE_SHEET_KEYS = BALANCE_SHEET_SECTIONS.flatMap((section) =>
  section.rows.map((row) => row.key),
)

const CASH_FLOW_KEYS = CASH_FLOW_SECTIONS.flatMap((section) =>
  section.rows.map((row) => row.key),
)

function isValidBalanceSheetSource(
  source: unknown,
): source is SecBalanceSheetSource {
  if (!isPlainObject(source)) return false
  return (
    isNonEmptyString(source.tag) &&
    (source.form === '10-K' || source.form === '10-K/A') &&
    isNonEmptyString(source.accessionNumber) &&
    isNonEmptyString(source.filed) &&
    isNonEmptyString(source.filingUrl) &&
    isNonEmptyString(source.periodEnd) &&
    formatSecDate(source.periodEnd) !== 'Unavailable'
  )
}

function isValidMetricEntry<S>(
  metric: unknown,
  isValidSource: (source: unknown) => source is S,
): boolean {
  if (!isPlainObject(metric)) return false

  const { value, unit, source } = metric
  if (value === null) {
    return (
      (unit === null || unit === 'USD') &&
      (source === null || isValidSource(source))
    )
  }

  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return false
  }

  if (unit !== 'USD') {
    return false
  }

  return source === null || isValidSource(source)
}

function isValidBalanceSheetYear(year: unknown): year is SecAnnualBalanceSheet {
  if (!isPlainObject(year)) return false
  if (
    typeof year.fiscalYear !== 'number' ||
    !Number.isInteger(year.fiscalYear) ||
    !isNonEmptyString(year.periodEnd) ||
    formatSecDate(year.periodEnd) === 'Unavailable'
  ) {
    return false
  }

  // Only check known fields so future backend additions (e.g. a new noncurrent asset line) are accepted.
  return BALANCE_SHEET_KEYS.every((key) =>
    isValidMetricEntry(year[key], isValidBalanceSheetSource),
  )
}

function isValidCashFlowYear(
  year: unknown,
): year is SecAnnualCashFlowStatement {
  if (!isPlainObject(year)) return false
  if (
    typeof year.fiscalYear !== 'number' ||
    !Number.isInteger(year.fiscalYear) ||
    !isNonEmptyString(year.periodEnd) ||
    formatSecDate(year.periodEnd) === 'Unavailable'
  ) {
    return false
  }

  // Only check known fields so future backend line-item additions pass validation cleanly.
  return CASH_FLOW_KEYS.every((key) =>
    isValidMetricEntry(year[key], isValidSecSource),
  )
}

export function isValidBalanceSheetResponse(
  data: unknown,
): data is SecAaplBalanceSheetResponse {
  if (!isPlainObject(data)) return false
  return (
    data.ticker === 'AAPL' &&
    data.cik === '0000320193' &&
    isNonEmptyString(data.companyName) &&
    Array.isArray(data.years) &&
    data.years.every(isValidBalanceSheetYear)
  )
}

export function isValidCashFlowResponse(
  data: unknown,
): data is SecAaplCashFlowStatementResponse {
  if (!isPlainObject(data)) return false
  return (
    data.ticker === 'AAPL' &&
    data.cik === '0000320193' &&
    isNonEmptyString(data.companyName) &&
    Array.isArray(data.years) &&
    data.years.every(isValidCashFlowYear)
  )
}

export async function fetchAaplBalanceSheet(
  options: FetchSecOptions = {},
): Promise<SecAaplBalanceSheetResponse> {
  return fetchSecJson(
    '/api/aapl/balance-sheet',
    'balance sheet',
    isValidBalanceSheetResponse,
    options,
  )
}

export async function fetchAaplCashFlow(
  options: FetchSecOptions = {},
): Promise<SecAaplCashFlowStatementResponse> {
  return fetchSecJson(
    '/api/aapl/cash-flow',
    'cash flow statement',
    isValidCashFlowResponse,
    options,
  )
}

function recordFiling(
  filingsByKey: Map<string, SecFilingLink>,
  params: {
    fiscalYear: number
    accessionNumber: string
    form: '10-K' | '10-K/A'
    filed: string
    filingUrl: string
    periodKey: string
    periodLabel: string
    metricLabel: string
  },
) {
  const safeUrl = safeSecFilingUrl(params.filingUrl)
  if (!safeUrl) return

  const key = `${params.fiscalYear}-${params.accessionNumber}-${params.periodKey}`
  const existing = filingsByKey.get(key)
  if (existing) {
    if (!existing.metrics.includes(params.metricLabel)) {
      existing.metrics.push(params.metricLabel)
    }
    return
  }

  filingsByKey.set(key, {
    key,
    fiscalYear: params.fiscalYear,
    periodLabel: params.periodLabel,
    form: params.form,
    filed: params.filed,
    filedLabel: formatSecDate(params.filed),
    accessionNumber: params.accessionNumber,
    filingUrl: safeUrl,
    metrics: [params.metricLabel],
  })
}

const multipleFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

function formatSecMultiple(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'Unavailable'
  }

  const formattedNumber = multipleFormatter.format(Math.abs(value))
  const numericDisplay = Number(formattedNumber.replaceAll(',', ''))
  const isNegative = value < 0 && numericDisplay > 0

  return isNegative ? `-${formattedNumber}x` : `${formattedNumber}x`
}

function sumOrNull(
  values: ReadonlyArray<number | null | undefined>,
): number | null {
  let total = 0
  for (const value of values) {
    if (value === null || value === undefined || !Number.isFinite(value)) {
      return null
    }
    total += value
  }
  return total
}

function sortRecentYears<T extends { periodEnd: string }>(years: T[]): T[] {
  return [...years]
    .sort((left, right) => left.periodEnd.localeCompare(right.periodEnd))
    .slice(-5)
}

// These snapshot metrics can be unified into src/lib/ + docs/formulas.md
// later once Apple's schema locks.
export function calculateSecBalanceSheetSnapshot(
  response: SecAaplBalanceSheetResponse,
  unit: SecDisplayUnit = 'billions',
): SecStatementSnapshot {
  const sortedYears = sortRecentYears(response.years)

  const currentRatioCells: SecSnapshotCell[] = sortedYears.map((year) => {
    const currentAssets = year.totalCurrentAssets.value
    const currentLiabilities = year.totalCurrentLiabilities.value

    if (
      currentAssets === null ||
      currentLiabilities === null ||
      !Number.isFinite(currentAssets) ||
      !Number.isFinite(currentLiabilities)
    ) {
      return {
        fiscalYear: year.fiscalYear,
        periodEnd: year.periodEnd,
        value: null,
        formattedValue: 'Unavailable',
      }
    }

    if (currentLiabilities <= 0) {
      return {
        fiscalYear: year.fiscalYear,
        periodEnd: year.periodEnd,
        value: null,
        formattedValue: 'Not meaningful',
      }
    }

    const ratio = currentAssets / currentLiabilities
    return {
      fiscalYear: year.fiscalYear,
      periodEnd: year.periodEnd,
      value: ratio,
      formattedValue: formatSecMultiple(ratio),
    }
  })

  const totalDebtCells: SecSnapshotCell[] = sortedYears.map((year) => {
    const totalDebt = sumOrNull([
      year.commercialPaper.value,
      year.currentTermDebt.value,
      year.noncurrentTermDebt.value,
    ])
    return {
      fiscalYear: year.fiscalYear,
      periodEnd: year.periodEnd,
      value: totalDebt,
      formattedValue: formatSecUsd(totalDebt, unit),
    }
  })

  const netCashCells: SecSnapshotCell[] = sortedYears.map((year, index) => {
    const totalDebt = totalDebtCells[index].value
    const cashAndSecurities = sumOrNull([
      year.cashAndCashEquivalents.value,
      year.currentMarketableSecurities.value,
      year.noncurrentMarketableSecurities.value,
    ])

    if (cashAndSecurities === null || totalDebt === null) {
      return {
        fiscalYear: year.fiscalYear,
        periodEnd: year.periodEnd,
        value: null,
        formattedValue: 'Unavailable',
      }
    }

    const netCash = cashAndSecurities - totalDebt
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
      'Key liquidity and debt metrics. Missing inputs show Unavailable, and zero or negative denominators show Not meaningful.',
    rows: [
      {
        id: 'currentRatio',
        label: 'Current ratio',
        description: 'Total current assets divided by total current liabilities.',
        cells: currentRatioCells,
      },
      {
        id: 'totalDebt',
        label: `Total debt (USD ${unit})`,
        description:
          'Commercial paper plus current and noncurrent term debt.',
        cells: totalDebtCells,
      },
      {
        id: 'netCashOrDebt',
        label: `Net cash / (net debt) (USD ${unit})`,
        description:
          'Cash plus current and noncurrent marketable securities minus total debt.',
        cells: netCashCells,
      },
    ],
  }
}

export function calculateSecCashFlowSnapshot(
  response: SecAaplCashFlowStatementResponse,
  unit: SecDisplayUnit = 'billions',
): SecStatementSnapshot {
  const sortedYears = sortRecentYears(response.years)

  return {
    title: 'Cash flow snapshot',
    subtitle:
      'Free cash flow uses operating cash flow plus capital expenditures (already reported as a negative outflow).',
    rows: [
      {
        id: 'freeCashFlow',
        label: `Free cash flow (USD ${unit})`,
        description:
          'Operating cash flow + property, plant, and equipment purchases (negative outflow).',
        cells: sortedYears.map((year) => {
          // Do not subtract: propertyPlantAndEquipmentPurchases is already negative.
          const freeCashFlow = sumOrNull([
            year.netCashFromOperatingActivities.value,
            year.propertyPlantAndEquipmentPurchases.value,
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

export function mapSecBalanceSheet(
  response: SecAaplBalanceSheetResponse,
  unit: SecDisplayUnit = 'billions',
): MappedSecStatement {
  const sortedYears = sortRecentYears(response.years)

  const fiscalYears = sortedYears.map((year) => ({
    fiscalYear: year.fiscalYear,
    fiscalYearLabel: `FY${year.fiscalYear}`,
    periodEnd: year.periodEnd,
    periodEndLabel: formatSecDate(year.periodEnd),
  }))

  const filingsByKey = new Map<string, SecFilingLink>()
  const sections: SecStatementSection[] = BALANCE_SHEET_SECTIONS.map((section) => ({
    id: section.id,
    title: section.title,
    rows: section.rows.map((rowDef) => ({
      id: rowDef.key,
      label: rowDef.label,
      kind: rowDef.kind ?? 'item',
      cells: sortedYears.map((year) => {
        const metric: SecBalanceSheetValue = year[rowDef.key]
        const source = metric.source
        const safeUrl = safeSecFilingUrl(source?.filingUrl)

        if (source) {
          recordFiling(filingsByKey, {
            fiscalYear: year.fiscalYear,
            accessionNumber: source.accessionNumber,
            form: source.form,
            filed: source.filed,
            filingUrl: source.filingUrl,
            periodKey: source.periodEnd,
            periodLabel: `As of ${formatSecDate(source.periodEnd)}`,
            metricLabel: rowDef.label,
          })
        }

        return {
          fiscalYear: year.fiscalYear,
          periodEnd: year.periodEnd,
          value: metric.value,
          formattedValue: formatSecUsd(metric.value, unit),
          form: source?.form ?? null,
          filingTitle: source
            ? `As of ${formatSecDate(source.periodEnd)} · Filed ${formatSecDate(source.filed)}`
            : null,
          safeFilingUrl: safeUrl,
        }
      }),
    })),
  }))

  return {
    title: `Balance sheet (${fiscalYears.length} fiscal ${
      fiscalYears.length === 1 ? 'year' : 'years'
    })`,
    subtitle:
      "Point-in-time snapshot of assets, liabilities, and shareholders' equity from SEC Form 10-K filings.",
    fiscalYears,
    sections,
    snapshot: calculateSecBalanceSheetSnapshot(response, unit),
    filings: [...filingsByKey.values()].sort(
      (left, right) =>
        right.fiscalYear - left.fiscalYear ||
        right.filed.localeCompare(left.filed) ||
        left.periodLabel.localeCompare(right.periodLabel) ||
        left.accessionNumber.localeCompare(right.accessionNumber),
    ),
  }
}

export function mapSecCashFlowStatement(
  response: SecAaplCashFlowStatementResponse,
  unit: SecDisplayUnit = 'billions',
): MappedSecStatement {
  const sortedYears = sortRecentYears(response.years)

  const fiscalYears = sortedYears.map((year) => ({
    fiscalYear: year.fiscalYear,
    fiscalYearLabel: `FY${year.fiscalYear}`,
    periodEnd: year.periodEnd,
    periodEndLabel: formatSecDate(year.periodEnd),
  }))

  const filingsByKey = new Map<string, SecFilingLink>()
  const sections: SecStatementSection[] = CASH_FLOW_SECTIONS.map((section) => ({
    id: section.id,
    title: section.title,
    rows: section.rows.map((rowDef) => ({
      id: rowDef.key,
      label: rowDef.label,
      kind: rowDef.kind ?? 'item',
      cells: sortedYears.map((year) => {
        const metric: SecCashFlowStatementValue = year[rowDef.key]
        const source: SecCashFlowStatementSource | null = metric.source
        const safeUrl = safeSecFilingUrl(source?.filingUrl)

        if (source) {
          recordFiling(filingsByKey, {
            fiscalYear: year.fiscalYear,
            accessionNumber: source.accessionNumber,
            form: source.form,
            filed: source.filed,
            filingUrl: source.filingUrl,
            periodKey: `${source.period.start}-${source.period.end}`,
            periodLabel: formatSecPeriodRange(
              source.period.start,
              source.period.end,
            ),
            metricLabel: rowDef.label,
          })
        }

        return {
          fiscalYear: year.fiscalYear,
          periodEnd: year.periodEnd,
          value: metric.value,
          formattedValue: formatSecUsd(metric.value, unit),
          form: source?.form ?? null,
          filingTitle: source
            ? `Period: ${formatSecPeriodRange(
                source.period.start,
                source.period.end,
              )} · Filed ${formatSecDate(source.filed)}`
            : null,
          safeFilingUrl: safeUrl,
        }
      }),
    })),
  }))

  return {
    title: `Cash flow statement (${fiscalYears.length} fiscal ${
      fiscalYears.length === 1 ? 'year' : 'years'
    })`,
    subtitle:
      'Operating, investing, and financing cash flows from SEC Form 10-K filings. Cash outflows are shown in parentheses.',
    fiscalYears,
    sections,
    snapshot: calculateSecCashFlowSnapshot(response, unit),
    filings: [...filingsByKey.values()].sort(
      (left, right) =>
        right.fiscalYear - left.fiscalYear ||
        right.filed.localeCompare(left.filed) ||
        left.periodLabel.localeCompare(right.periodLabel) ||
        left.accessionNumber.localeCompare(right.accessionNumber),
    ),
  }
}

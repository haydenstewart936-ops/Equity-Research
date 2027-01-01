import { useState } from 'react'
import { formatFinancialAmount } from '../lib/financialFormatting'

export interface FinancialStatementRow {
  label: string
  values: number[]
  isSubtotal?: boolean
}

export interface FinancialStatementTab {
  id: string
  label: string
  rows: FinancialStatementRow[]
}

interface FinancialStatementTabsProps {
  fiscalYears: string[]
  tabs: FinancialStatementTab[]
}

export function FinancialStatementTabs({ fiscalYears, tabs }: FinancialStatementTabsProps) {
  const [activeTabId, setActiveTabId] = useState(tabs[0]?.id ?? '')
  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? tabs[0]

  if (!activeTab) return null

  return (
    <section aria-label="Company financial statements">
      <div className="flex flex-wrap gap-2 border-b border-slate-200" role="tablist" aria-label="Financial statements">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            id={`tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={tab.id === activeTab.id}
            aria-controls={`panel-${tab.id}`}
            className={`border-b-2 px-3 py-2 text-sm font-medium ${
              tab.id === activeTab.id
                ? 'border-blue-700 text-blue-800'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
            onClick={() => setActiveTabId(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div
        className="overflow-x-auto py-4"
        role="tabpanel"
        id={`panel-${activeTab.id}`}
        aria-labelledby={`tab-${activeTab.id}`}
        tabIndex={0}
      >
        <table className="w-full min-w-[720px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-300">
              <th className="px-3 py-2.5 font-semibold" scope="col">
                Line item <span className="font-normal text-slate-500">(USD millions)</span>
              </th>
              {fiscalYears.map((year) => (
                <th className="px-3 py-2.5 text-right font-semibold" key={year} scope="col">
                  {year}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {activeTab.rows.map((row) => (
              <tr
                className={`border-b border-slate-100 ${
                  row.isSubtotal ? 'font-semibold text-slate-900' : 'text-slate-700'
                }`}
                key={row.label}
              >
                <th
                  className={`px-3 py-2.5 text-left ${row.isSubtotal ? 'font-semibold' : 'font-normal'}`}
                  scope="row"
                >
                  {row.label}
                </th>
                {row.values.map((value, index) => (
                  <td className="px-3 py-2.5 text-right tabular-nums" key={`${row.label}-${index}`}>
                    {formatFinancialAmount(value)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">Expenses and cash outflows are shown in parentheses.</p>
    </section>
  )
}

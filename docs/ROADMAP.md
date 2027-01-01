# Roadmap

## Completed

### Fictional sample companies
- [x] Set up React, TypeScript, Vite, Tailwind CSS, React Router, Recharts, and Vitest.
- [x] Define financial statement types and three fictional sample companies with opening balance sheets and five fiscal years of statements.
- [x] Add hand-checked tests for statement subtotals and cross-statement links across all three sample companies.
- [x] Build sample company profile pages (`/companies/:ticker`) with routed statement tabs and ratios.
- [x] Add an illustrative five-year DCF calculator with WACC, terminal value, and a 5 × 5 sensitivity table.
- [x] Add a side-by-side `/compare` view for the three fictional sample companies with fiscal year selection and margin comparison chart.
- [x] Deploy the app to Vercel.

### Real SEC EDGAR filing data
- [x] Add Apple SEC EDGAR income statement, balance sheet, and cash flow serverless endpoints (`/api/aapl/*`) with saved-fixture and API handler tests.
- [x] Reconcile Apple balance sheet (including FY 2025–FY 2026 intangible assets) and all three cash flow sections (including equity-award tax withholding payments) to exact `$0` differences across five years.
- [x] Build `/sec/AAPL` with lazy-loaded, cached Income Statement, Balance Sheet, and Cash Flow tabs, unified USD billions/millions toggle, ratios, balance sheet/cash flow snapshots, Recharts charts, and clickable `sec.gov` filing links.
- [x] Add reusable SEC ticker validation, ticker-to-CIK lookup, live debounced company search (`/api/sec/search`), and dynamic multi-company income statement endpoint (`/api/sec/:ticker/income-statement`) and route (`/sec/:ticker`).
- [x] Add dynamic SEC Balance Sheet and Cash Flow tabs on `/sec/:ticker`, aligned balance sheet years, USD-millions tables with N/A for missing facts, and source-linked debt component details.
- [x] Deduplicate shared SEC chart and data helpers (`src/data/secShared.ts`, `src/components/SecChartParts.tsx`) and update `docs/formulas.md`.
- [x] Add a **Real SEC EDGAR companies** comparison mode on `/compare?mode=sec&tickers=...` supporting 2–4 public companies, quick-add chips (`AAPL`, `MSFT`, `WMT`, `NVDA`), exact period-end dates, and a margin comparison chart.
- [x] Add an interactive **DCF valuation** tab on `/sec/AAPL` pre-filled from Apple's audited latest 10-K, with user-entered market price, SEC-sourced weighted-average diluted shares and filing source, 5-year UFCF forecast, EV-to-equity bridge, and 5 × 5 sensitivity table.
- [x] Add a source-linked, blank-by-default DCF tab for eligible `/sec/:ticker` companies, with SEC valuation inputs and explicit exclusions for banks, insurers, REITs, and unclassified issuers.

## Later

- [ ] Integrate live market quotes (with appropriate licensing/server proxying).
- [ ] Save research and custom DCF assumptions with Supabase.
- [ ] Add AI-assisted filing summaries and analysis.

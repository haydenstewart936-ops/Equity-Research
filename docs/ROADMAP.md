# Roadmap

## Completed

### Foundation and internal verification
- [x] Set up React, TypeScript, Vite, Tailwind CSS, React Router, Recharts, and Vitest.
- [x] Define financial statement types and three fictional sample companies with opening balance sheets and five fiscal years of statements (retained internally to back Vitest formula and cross-statement checks).
- [x] Add hand-checked tests for statement subtotals, financial ratios, cross-statement links, and DCF calculations.
- [x] Deploy the app to Vercel.

### Real SEC EDGAR equity research platform
- [x] Add Apple SEC EDGAR income statement, balance sheet, and cash flow serverless endpoints (`/api/aapl/*`) with saved-fixture and API handler tests.
- [x] Reconcile Apple balance sheet (including FY 2025–FY 2026 intangible assets) and all three cash flow sections (including equity-award tax withholding payments) to exact `$0` differences across five years.
- [x] Build `/sec/AAPL` with lazy-loaded, cached Income Statement, Balance Sheet, and Cash Flow tabs, unified USD billions/millions toggle, ratios, balance sheet/cash flow snapshots, Recharts charts, and clickable `sec.gov` filing links.
- [x] Add reusable SEC ticker validation, ticker-to-CIK lookup, live debounced company search (`/api/sec/search`), and dynamic multi-company endpoints (`/api/sec/:ticker/income-statement`, balance sheet, cash flow, and valuation inputs).
- [x] Build full `/sec/:ticker` parity with Income Statement, Balance Sheet, and Cash Flow tabs, ratios/snapshots, Recharts charts, exact period-end dates, and source-linked debt component details.
- [x] Deduplicate shared SEC chart and data helpers (`src/data/secShared.ts`, `src/components/SecChartParts.tsx`) and document derived metrics in `docs/formulas.md`.
- [x] Add an interactive **DCF valuation** tab on `/sec/AAPL` pre-filled from Apple's audited latest 10-K, with user-entered market price, SEC-sourced weighted-average diluted shares and filing source, 5-year UFCF forecast, EV-to-equity bridge, and 5 × 5 sensitivity table.
- [x] Add a source-linked, blank-by-default DCF tab for eligible `/sec/:ticker` companies, with SEC valuation inputs and explicit exclusions for banks, insurers, REITs, and unclassified issuers.
- [x] Apply the compact editorial olive theme and apply route-level code splitting (`React.lazy()` and `<Suspense>`).
- [x] Remove fictional sample companies from the live UI and add a persistent editorial olive top header (`SiteHeader.tsx`) with quick ticker-jump navigation.
- [x] Add the Option B research layout with a compact notes drawer.
- [x] Add a dedicated Settings page with About this tool and Creator sections.
- [x] Add RFC-4180 CSV export (with formula-injection protection) across all three financial statement tables (`/sec/AAPL` and `/sec/:ticker`).
- [x] Add local-first saved research storage and UI components (`src/data/savedResearch.ts`, `WatchlistButton.tsx`, `WatchlistSection.tsx`, `ResearchNotesCard.tsx`) backed by browser `localStorage`.
- [x] Add a cached SEC filings feed for one company or featured tickers, and a lazy-loaded Filings tab on `/sec/AAPL` and `/sec/:ticker`.
- [x] Add the cached Finnhub market quote API (`GET /api/market/quote`) with server-side API-key handling.
- [x] Upgrade `/compare` with a Revenue comparison Recharts bar chart alongside Operating margin vs. Net profit margin, RFC-4180 CSV export, and a Copy link button for shareable URLs.

## Later

- [ ] Sync watchlists, research notes, and saved DCF assumptions to the cloud with Supabase.
- [ ] Display market quotes in the company research pages using the server-side quote API.
- [ ] Add AI-assisted filing summaries and analysis.

# Equity Research

Equity research web application built with React, TypeScript, Vite, Tailwind CSS, React Router, Recharts, and Vitest. The app clearly separates **fictional sample companies** (labeled `Sample data`) from **real SEC EDGAR filing data** (labeled `SEC EDGAR filing data`).

## Features

### Real SEC EDGAR data (`/sec/AAPL`)

- Five fiscal years of audited Apple Inc. (`AAPL`, CIK `0000320193`) financial statements served through serverless functions from the U.S. SEC EDGAR Company Facts API:
  - **Income statement** (`/api/aapl/income-statement`): revenue, operating income, net income, YoY revenue growth, operating margin, net profit margin, and a grouped bar chart.
  - **Balance sheet** (`/api/aapl/balance-sheet`): full assets, liabilities, and shareholders' equity breakdown, current ratio, total debt, net cash / (net debt), and a cash vs. debt chart.
  - **Cash flow statement** (`/api/aapl/cash-flow`): operating, investing, and financing cash flows (including tax withholding payments for equity awards), free cash flow, and an operating cash flow / CapEx / FCF chart.
- Lazy-loads each tab on first click and caches responses in state while switching tabs.
- Unified **USD billions / USD millions** display toggle across all three statements and charts.
- Clickable links to the source `10-K` / `10-K/A` filings on `sec.gov`, with period dates and filing dates.
- Clean handling for loading, HTTP `429` rate limits (`Retry-After`), server/network errors, and retry actions.
- Missing (`null`) values display `Unavailable` (never `$0`); ratios with zero or negative denominators display `Not meaningful`; negative amounts and cash outflows appear in parentheses.

### Fictional sample companies (`/companies/:ticker`)

- Unified home page search across both Apple (`Apple`, `Apple Inc.`, `AAPL`, `0000320193`) and the fictional sample companies.
- Five fiscal years of linked sample income statements, balance sheets, and cash flow statements (labeled `Sample data`).
- Financial ratios (growth, margins, EPS, free cash flow, debt-to-equity, ROE, ROIC).
- Interactive 5-year discounted cash flow (DCF) valuation calculator with editable WACC/terminal growth assumptions and a 5 × 5 sensitivity table.

## Local development

Install dependencies:

```sh
npm install
```

Run the Vite frontend dev server (sample companies work immediately):

```sh
npm run dev
```

To run the `/api/aapl/*` serverless functions locally, add your SEC-compliant contact string to an ignored `.env.local` file and run Vercel's dev server:

```sh
SEC_USER_AGENT="Equity Research App your-email@example.com"
```

```sh
vercel dev
```

`SEC_USER_AGENT` is a **server-only** environment variable read at request time by the API functions. Never place credentials, API keys, or contact strings in frontend code or committed files.

## Verification

```sh
npm test       # Vitest unit and reconciliation tests
npm run build  # TypeScript check (tsc -b) and Vite production build
npm run lint   # oxlint
```

## Documentation

- [`docs/formulas.md`](docs/formulas.md) — financial statement formulas, ratio definitions, DCF equations, and SEC EDGAR derived metrics.
- [`docs/sec-edgar.md`](docs/sec-edgar.md) — SEC EDGAR endpoint details, XBRL tag selection rules, caching, and offline fixture checks.
- [`docs/ROADMAP.md`](docs/ROADMAP.md) — completed and planned features.

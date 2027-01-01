# Equity Research

Equity research web application built with React, TypeScript, Vite, Tailwind CSS, React Router, Recharts, and Vitest. The app strictly separates **real SEC EDGAR filing data** (emerald `SEC EDGAR filing data` badge) from **fictional sample companies** (amber `Sample data` badge).

## Features

### Real SEC EDGAR filing data

- **Live company search** on the home page (`GET /api/sec/search?q=...`): debounced search across U.S. public companies in the SEC EDGAR directory (2+ characters), linking directly to `/sec/:ticker`.
- **Dynamic income statements** (`/sec/:ticker` via `GET /api/sec/:ticker/income-statement`): five fiscal years of audited Form `10-K` / `10-K/A` revenue, operating income, net income, margins/growth, Recharts grouped bar chart, exact period-end dates, and clickable `sec.gov` filing links. Handles `400`, `404`, `429` (`Retry-After`), and `502`/network errors cleanly.
- **Full Apple Inc. workspace** (`/sec/AAPL`):
  - **Income statement**, **Balance sheet**, and **Cash flow statement** tabs (lazy-loaded on first click and cached in state) with a unified **USD billions / USD millions** toggle, snapshots (current ratio, total debt, net cash / net debt, free cash flow), and three Recharts charts.
  - **DCF valuation** tab pre-filled from Apple's latest audited 10-K (revenue, operating margin, D&A %, CapEx %, total debt, cash & marketable securities) with explicit **user-entered** placeholders for share price and diluted shares (not live market data), 5-year UFCF forecast, WACC, terminal value, EV-to-equity bridge, and a 5 × 5 sensitivity table.
- **Public-company comparison** (`/compare?mode=sec&tickers=AAPL,MSFT,WMT`): compare 2–4 real SEC EDGAR companies side by side with URL-persisted tickers, quick-add chips (`AAPL`, `MSFT`, `WMT`, `NVDA`), exact fiscal period-end dates, and an Operating margin vs. Net profit margin chart.
- Missing (`null`) values always display `Unavailable` (never `$0`); ratios with zero or negative denominators display `Not meaningful`; negative amounts and cash outflows appear in parentheses.

### Fictional sample companies

- **Company profiles** (`/companies/:ticker`): three fictional companies with five fiscal years of linked income statements, balance sheets, cash flow statements, financial ratios, and an illustrative 5-year DCF calculator.
- **Sample comparison** (`/compare?mode=sample`): side-by-side comparison across the three fictional companies with fiscal year selector and margin comparison chart.

## Local development

Install dependencies:

```sh
npm install
```

Run the Vite frontend dev server (sample companies work immediately):

```sh
npm run dev
```

To run the `/api/aapl/*` and `/api/sec/*` serverless functions locally, add your SEC-compliant contact string to an ignored `.env.local` file and run Vercel's dev server:

```sh
SEC_USER_AGENT="Equity Research App your-email@example.com"
```

```sh
vercel dev
```

`SEC_USER_AGENT` is a **server-only** environment variable read at request time by the API functions. Never place credentials, API keys, or contact strings in frontend code or committed files.

## Verification

```sh
npm test       # Vitest unit, API, and 5-year reconciliation tests
npm run build  # TypeScript check (tsc -b) and Vite production build
npm run lint   # oxlint
```

## Documentation

- [`docs/formulas.md`](docs/formulas.md) — financial statement formulas, ratio definitions, DCF equations, and SEC EDGAR derived metrics.
- [`docs/sec-edgar.md`](docs/sec-edgar.md) — SEC EDGAR endpoint details, XBRL tag selection rules, caching, and offline fixture checks.
- [`docs/ROADMAP.md`](docs/ROADMAP.md) — completed and planned features.

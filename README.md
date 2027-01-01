# Equity Research

Equity research web application built with React, TypeScript, Vite, Tailwind CSS, React Router, Recharts, and Vitest. The live user interface displays real U.S. public-company financial data sourced from SEC EDGAR Company Facts filings (Form `10-K` / `10-K/A`).

## Features

- **Persistent navigation header** (`SiteHeader.tsx`): compact top bar with links to Home (`/`), Compare (`/compare`), and Apple (`/sec/AAPL`), plus a quick ticker-jump input that validates tickers and navigates directly to `/sec/:ticker`.
- **Live SEC EDGAR company search** (`/` via `GET /api/sec/search?q=...`): debounced search across U.S. public companies (2+ characters) plus featured quick-launch cards (`AAPL`, `MSFT`, `WMT`, `NVDA`, `JPM`).
- **Dynamic public-company workspace** (`/sec/:ticker`):
  - **Income statement**, **Balance sheet**, and **Cash flow statement** tabs with a unified **USD billions / USD millions** toggle, ratios and balance sheet/cash flow snapshots, Recharts charts, exact fiscal period-end dates, source-linked debt component details, and clickable `sec.gov` filing links.
  - **DCF valuation** tab: pre-filled with audited historical baselines on `/sec/AAPL` (using SEC weighted-average diluted shares and filing source), and a blank-by-default, source-linked DCF tab for eligible `/sec/:ticker` issuers with explicit exclusions for banks, insurers, REITs, and unclassified SIC codes. Share price and unsourced assumptions are always explicit user inputs.
  - Handles `400`, `404`, `429` (`Retry-After`), and `502`/network errors cleanly.
- **Public-company comparison** (`/compare?tickers=AAPL,MSFT,WMT`): compare 2–4 real SEC EDGAR companies side by side with URL-persisted tickers, quick-add chips (`AAPL`, `MSFT`, `WMT`, `NVDA`), exact fiscal period-end dates, Revenue comparison and Operating margin vs. Net profit margin Recharts charts, a Copy link button, and one-click CSV export.
- **RFC-4180 CSV export**: available on all three financial statement tables (`/sec/AAPL` and `/sec/:ticker`) and on `/compare`, with formula-injection protection for untrusted text cells while preserving negative numeric values and leaving missing values blank rather than `0`.
- **Local-first saved research modules** (`src/data/savedResearch.ts`, `WatchlistButton.tsx`, `WatchlistSection.tsx`, `ResearchNotesCard.tsx`): browser `localStorage`-backed storage and UI components for watchlists, research notes, and saved DCF assumptions (ready for future cloud sync with Supabase).
- **Route-level code splitting**: heavy routes (`/compare`, `/sec/AAPL`, `/sec/:ticker`) are loaded on demand with `React.lazy()` and `<Suspense>` to reduce the initial bundle size.
- **Data accuracy conventions**: missing (`null`) values display `Unavailable` (never `$0`); ratios with zero or negative denominators display `Not meaningful`; negative amounts and cash outflows appear in parentheses.

Note: Fictional sample-company data modules and ratio/DCF calculation fixtures remain in the repository internally to back Vitest formula and reconciliation tests, but are no longer exposed in the live user interface.

## Local development

Install dependencies:

```sh
npm install
```

Run the Vite frontend dev server:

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

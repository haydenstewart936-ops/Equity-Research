# SEC EDGAR Apple statements

The SEC endpoints currently support Apple (AAPL, CIK 0000320193). They return the five most recent annual periods from SEC Company Facts, with each value linked to the filing that supplied it.

| Endpoint | Response |
| --- | --- |
| `GET /api/aapl/income-statement` | Revenue, operating income, and net income |
| `GET /api/aapl/balance-sheet` | Current and noncurrent assets, liabilities, and shareholders' equity |
| `GET /api/aapl/cash-flow` | Operating, investing, and financing cash flows |

Values use the SEC's native USD units. A missing line item is returned as `{ "value": null, "unit": null, "source": null }`; it is never filled with zero. Each reported value includes its XBRL tag, filing form, accession number, filing date, and filing URL. Duration values also include their start and end dates. Balance sheet values include their point-in-time end date.

## Local use

1. Add your SEC-compliant contact string as `SEC_USER_AGENT` in the ignored `.env.local` file. Do not place its value in tracked files or logs.
2. Run `vercel dev` from the project directory.
3. Request one of the GET endpoints listed above.

For a deployed Vercel project, configure `SEC_USER_AGENT` as a server environment variable in the Vercel project settings. It is read by the function at request time and is not included in the JSON response.

## Selection rules

- Only USD facts from Forms 10-K and 10-K/A are considered.
- Income statement and cash flow facts are duration facts. Their `start` and `end` dates must span 330 to 400 days, which includes Apple's 52- and 53-week fiscal years and excludes quarterly and year-to-date facts.
- Balance sheet facts are instant facts: they must have an `end` date and no `start` date. They are not tested against the 330–400 day duration window.
- The five most recent distinct period end dates determine the years. The XBRL `fy` field is not used to select or label a period.
- For each tag and period end, the latest `filed` fact is selected. Alternate standard tags are checked when Apple's preferred tag is absent for a year. A later 10-K/A therefore replaces the earlier value for the same period.
- Cash flow outflows are returned as negative values so the JSON follows the sign presentation in Apple's cash flow statement. Inflows and subtotals retain their reported signs.
- Missing facts remain `null`; the endpoints do not fill them with zero.

## Caching and SEC access

Each endpoint uses the same request pattern: Vercel's CDN caches a successful response for one day and can serve stale data while revalidating. A warm function instance caches the parsed statements for six hours and deduplicates concurrent requests. Upstream requests from that instance are spaced by at least one second. A 429 response honors `Retry-After`, fails fast during the cooldown, and is not cached.

The in-memory limiter is per function instance. Without shared storage, a hard global rate cap across simultaneous cold instances is not guaranteed. Each function makes one Company Facts request for the fixed AAPL CIK and relies on the CDN cache for normal repeat traffic.

## Offline test data and filing checks

`src/lib/fixtures/aapl-companyfacts.json` is a trimmed saved SEC Company Facts snapshot for the income statement tags. `src/lib/fixtures/aapl-statements-companyfacts.json` is a saved snapshot of the mapped balance sheet and cash flow tags. Vitest reads these files and makes no SEC network calls.

Expected income statement values were checked against Apple's audited Consolidated Statements of Operations:

- [Apple 2024 Form 10-K](https://www.sec.gov/Archives/edgar/data/320193/000032019324000123/aapl-20240928.htm), including FY 2022.
- [Apple 2025 Form 10-K](https://www.sec.gov/Archives/edgar/data/320193/000032019325000079/aapl-20250927.htm), including FY 2023.
- [Apple 2026 Form 10-K](https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/aapl-20260926.htm), including FY 2024 through FY 2026.

The FY 2026 balance sheet tests check total current assets of $173,857 million, total assets of $404,548 million, total liabilities of $292,455 million, and shareholders' equity of $112,093 million. Cash flow tests check operating cash flow of $145,097 million, investing cash flow of -$17,280 million, financing cash flow of -$127,446 million, and a $371 million increase in cash. Financing cash flows include tax withholding payments related to net share settlement of equity awards (`PaymentsRelatedToTaxWithholdingForShareBasedCompensation`, returned as negative outflows with `-0` normalized to `0`). Reconciliation tests verify exact $0 differences across FY 2022–FY 2026 for the balance sheet subtotals and equation (`A = L + E`) and all three cash flow sections plus net change in cash. These values were checked against the same 2026 Form 10-K's Consolidated Balance Sheets and Consolidated Statements of Cash Flows.

The filing tables show USD millions; divide an API USD value by 1,000,000 to compare it with a filing table.

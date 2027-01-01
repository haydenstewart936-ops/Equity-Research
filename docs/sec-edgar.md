# SEC EDGAR statements

The fixed `/api/aapl/*` endpoints serve Apple (AAPL, CIK 0000320193) and return its five most recent annual periods from SEC Company Facts. The dynamic `/api/sec/:ticker/*` statement routes support companies resolved through the SEC company directory; see [Multi-company SEC routes](#multi-company-sec-routes).

| Endpoint | Response |
| --- | --- |
| `GET /api/aapl/income-statement` | Revenue, operating income, net income, and weighted-average diluted shares |
| `GET /api/aapl/balance-sheet` | Current and noncurrent assets, liabilities, and shareholders' equity |
| `GET /api/aapl/cash-flow` | Operating, investing, and financing cash flows |

The `/sec/AAPL` page presents income statement, balance sheet, cash flow, and filings tabs. Its income statement view includes a chart and a key margins and growth section. The reusable `src/lib/secTickerLookup.ts` helper validates ticker input and turns SEC `company_tickers.json` entries into a zero-padded CIK and company title for live company search and the dynamic SEC routes.

Values use the SEC's native USD units. Missing facts remain `null`; they are not filled with zero. Directly reported values include their XBRL tag, filing form, accession number, filing date, and filing URL. For the Apple endpoints, cash flow values include their start and end dates, and balance sheet values are point-in-time values for their period end. A derived balance sheet value has no single XBRL source tag and therefore has a `null` source.

## Multi-company SEC routes

The dynamic SEC routes resolve a ticker through the SEC company directory and load its Company Facts data using the shared six-hour cache, request queue, cooldown, and 15-second upstream timeout. The valuation-inputs route also loads SEC company submissions metadata to identify the issuer's SIC industry code.

| Endpoint | Response |
| --- | --- |
| `GET /api/sec/:ticker/balance-sheet` | Up to five annual balance sheets with cash, short-term investments, receivables, inventory, assets, debt, liabilities, and equity |
| `GET /api/sec/:ticker/cash-flow` | Up to five annual cash flow statements with net income, operating/investing/financing cash flow, capital expenditures, dividends, repurchases, and net cash change |
| `GET /api/sec/:ticker/valuation-inputs` | The latest annual period's income, cash flow, balance sheet, share-count, tax, investment, and SIC classification inputs for a DCF model |

These endpoints keep the existing `/api/aapl/*`, `/api/sec/search`, and `/api/sec/:ticker/income-statement` response contracts unchanged. Balance sheet values use `SecMultiCompanyInstantSource`, which reports the period end but deliberately has no `periodStart`. Duration statement values include both period start and end. All amounts use USD, and each value keeps its direct SEC fact source.

The `/sec/:ticker` page provides Income Statement, Balance Sheet, Cash Flow, and DCF valuation tabs. The DCF tab loads its valuation inputs on demand. It is unavailable for SEC SIC classifications associated with banks and other banking institutions (6000–6199), insurance carriers (6300–6399), and real estate investment trusts (6798), because this standard enterprise-value DCF does not model their capital structures or cash-flow conventions. The tab also stays unavailable when the SIC classification is missing or unusable. The notice shows the SIC and its SEC company-submissions source.

Balance sheet years are selected from the annual income statement period ends, and only instant balance facts for those exact dates are displayed; another instant fact in the same 10-K does not create a column. The balance sheet labels each column “As of” its period end, while cash flow labels the period it covers. Tables default to USD millions and display missing values as `N/A`; reported numeric zero remains zero. Short- and long-term debt totals have a separate, source-linked component detail section. Those details are already included in the totals and must not be added again.

### Company Facts selection rules

- Balance sheet fields use USD instant facts from 10-K or 10-K/A filings (facts with no `start`) matched to annual income statement period ends. Cash flow and income statement fields use USD duration facts spanning 330–400 days.
- Income statement and cash flow year lists use their five most recent distinct period ends. The balance sheet uses the income statement's annual period ends, even if a 10-K contains other instant fact dates. `fiscalYear` is the calendar year in `periodEnd`, not the SEC `fy` field.
- When facts for the same tag and period are restated, the newest `filed` date wins. Filing accession number breaks a same-day tie, followed by the preferred-tag order. This lets a later 10-K/A using an alternate tag replace an older fact.
- Tag fallbacks are used when a preferred tag is absent. Examples include `ShortTermInvestments` before `MarketableSecuritiesCurrent`, `LongTermDebtNoncurrent` before `LongTermDebt`, and `NetIncomeLoss` before `NetIncomeLossAvailableToCommonStockholdersBasic`. `ProfitLoss` is not used as net income.
- `DebtCurrent` is treated as a combined current debt and lease-obligation total; its taxonomy definition includes both, so its component is labeled `debtCurrentIncludingLeases` and is not added to other debt tags. `ShortTermDebtCurrent` is not present in the 2026 US-GAAP taxonomy. Otherwise, `ShortTermBorrowings` (short-term debt by original maturity) is used instead of `CommercialPaper`, because commercial paper is part of short-term borrowing; `LongTermDebtCurrent` (current maturities of long-term debt) is a separate component and is added. If `ShortTermBorrowings` is absent, `CommercialPaper` can supply that component. `LongTermDebtNoncurrent` is preferred for long-term debt. When `LongTermDebt` is used as the fallback, the parser subtracts the reported `LongTermDebtCurrent` amount so current maturities are not counted in both debt fields; both source facts are shown in `components`.
- Cash flow outflows are returned as negative values. `PaymentsToAcquirePropertyPlantAndEquipment`, `PaymentsOfDividends`, and `PaymentsForRepurchaseOfCommonStock` are multiplied by -1; a resulting negative zero is returned as `0`.
- A missing fact remains `{ value: null, unit: null, source: null }`. The parser does not infer a missing balance sheet or cash flow fact from zero.
- Valuation inputs combine the latest annual period's revenue, operating income, pretax income, income tax expense, net income, operating cash flow, capital expenditures, depreciation and amortization, cash, short-term and noncurrent marketable securities, debt, and share counts. Pretax income uses `IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest` with an alternate standard US-GAAP tag fallback; tax expense uses `IncomeTaxExpenseBenefit`. Noncurrent marketable securities use `MarketableSecuritiesNoncurrent` with a standard available-for-sale debt securities fallback. Facts are matched to the selected annual period; missing facts stay null.
- The DCF adapter derives operating margin, effective tax rate, D&A/revenue, CapEx/revenue, total debt, and cash plus marketable securities from reported inputs. Debt totals require both current and noncurrent values; cash and investments totals require cash, short-term investments, and noncurrent marketable securities. Missing components are not treated as zero. Each derived DCF input displays all available source facts. Unavailable model assumptions (including share price, beta, growth rates, and costs of capital) start blank and are labeled as user inputs, not SEC data.
- `dilutedShares` uses only the annual `WeightedAverageNumberOfDilutedSharesOutstanding` fact for the selected period. It remains null when that fact is missing; DEI shares are never used as diluted shares.
- `sharesOutstanding` separately reports `dei:EntityCommonStockSharesOutstanding` when its instant date is on or up to 90 days after the selected period end. Its source includes that actual date. This is a point-in-time common share count, not a diluted weighted average, and must not be used to calculate diluted EPS or a diluted per-share DCF value.
- The valuation response also includes SIC metadata from `https://data.sec.gov/submissions/CIK##########.json`. SIC 6000–6199 is classified as a banking/financial institution, 6300–6399 as an insurance carrier, and 6798 as a REIT. A missing SIC remains unknown and disables the DCF rather than assuming eligibility.

The saved MSFT/WMT statements fixture used by parser and route tests is deterministic sample data, not a filing-checked source and not returned by the live endpoints.

## Recent SEC filings and market quotes

| Endpoint | Response |
| --- | --- |
| `GET /api/sec/:ticker/filings` | Recent supported SEC filings for one company; accepts optional `form` and `limit` query parameters |
| `GET /api/sec/recent-filings` | A capped, newest-first filing feed across the featured tickers or an optional ticker list |
| `GET /api/market/quote?ticker=AAPL` | A Finnhub market quote for one normalized ticker |

The SEC filing feed includes recent 10-K, 10-Q, 8-K, and Form 4 filings (including amendments), with filing dates, report dates, primary-document descriptions, and SEC filing links. `items` is `string[] | null`; it contains the filing item codes when SEC provides them. The submissions endpoint supplies Form 4 filing metadata and a link to the filing, not insider transaction quantities or buy/sell classifications. Those details require parsing the linked Form 4 XML and are not inferred by this feed.

The market quote endpoint is server-side only. It reads `FINNHUB_API_KEY` from the server environment and sends it to Finnhub in the `X-Finnhub-Token` request header; the key is not part of the URL or response. An unset or blank key returns `503` with a configuration message. Finnhub requests have a 10-second timeout, and successful quote responses are cached for 60 seconds in a warm function instance and by Vercel's CDN. Missing or nonpositive current-price data is returned as not found, not as a zero-price quote.

## Local use

1. Add your SEC-compliant contact string as `SEC_USER_AGENT` in the ignored `.env.local` file. Do not place its value in tracked files or logs.
2. Run `vercel dev` from the project directory.
3. Request one of the GET endpoints listed above. For example, try `/api/sec/MSFT/balance-sheet`, `/api/sec/WMT/cash-flow`, or `/api/sec/MSFT/valuation-inputs`.

For a deployed Vercel project, configure `SEC_USER_AGENT` as a server environment variable in the Vercel project settings. It is read by the function at request time and is not included in its JSON response.

## Apple-specific selection rules

- Only facts from Forms 10-K and 10-K/A are considered; financial statement amounts use USD.
- Income statement and cash flow facts are duration facts. Their `start` and `end` dates must span 330 to 400 days, which includes Apple's 52- and 53-week fiscal years and excludes quarterly and year-to-date facts.
- Weighted-average diluted shares use the annual `WeightedAverageNumberOfDilutedSharesOutstanding` fact in `shares`, matched to the income statement period end. The DCF uses this value only; if it is absent, its input remains blank. The displayed source includes the period, XBRL tag, and SEC filing link.
- Balance sheet facts are instant facts: they must have an `end` date and no `start` date. They are not tested against the 330–400 day duration window.
- The five most recent distinct period end dates determine the years. The XBRL `fy` field is not used to select or label a period.
- For a period end, the latest `filed` fact wins before tag preference is considered. Alternate standard tags are checked when Apple's preferred tag is absent. A newer 10-K/A using an alternate tag therefore replaces an older preferred-tag fact.
- The restricted-cash cash flow tag is not used as a balance sheet cash fallback.
- Cash flow outflows are returned as negative values so JSON follows Apple's statement presentation. Inflows and subtotals retain their reported signs.

## Noncurrent intangible assets

Apple's 2026 Form 10-K reports noncurrent intangible assets of $11,093 million for FY 2025 and $20,278 million for FY 2026. The filing uses the issuer-specific XBRL tag `aapl:IntangibleAssetExcludingGoodwillAfterAccumulatedAmortizationNoncurrent`. SEC Company Facts omits this custom namespace, so `src/lib/fixtures/aapl-statements-companyfacts.json` includes the two filing facts from Apple's 2026 Form 10-K.

When the custom fact is absent from a live Company Facts response, the parser derives the value as:

`total noncurrent assets - noncurrent marketable securities - property, plant and equipment - other noncurrent assets`

That residual is $11,093 million for FY 2025 and $20,278 million for FY 2026. A zero residual in an earlier year remains `null`, since Apple did not report a separate intangible-assets line for that period. The five-year reconciliation test counts `null` as zero only while adding the displayed noncurrent asset components to compare with the reported subtotal.

## Caching and SEC access

SEC statement and valuation-input routes use Vercel's one-day CDN cache. A warm function instance caches parsed Company Facts and submissions metadata for six hours and deduplicates concurrent requests. SEC upstream requests from an instance are spaced by at least one second. A 429 response honors `Retry-After`, fails fast during cooldown, and is not cached. Apple functions request its fixed CIK; dynamic company functions resolve a ticker and then request the corresponding CIK's Company Facts. The valuation-inputs route additionally requests that CIK's SEC submissions metadata.

The SEC filings feed uses a 30-minute Vercel CDN cache with stale-while-revalidate and a six-hour warm-instance cache for SEC submissions. The Finnhub market quote endpoint has a 60-second warm-instance cache and a 60-second Vercel CDN cache with stale-while-revalidate. Its API key is required only on the server and is read from `FINNHUB_API_KEY`.

The in-memory limiter is per function instance. Without shared storage, a hard global rate cap across simultaneous cold instances is not guaranteed. Dynamic company functions make one Company Facts request for the resolved CIK and rely on the CDN cache for normal repeat traffic.

## Offline test data and filing checks

`src/lib/fixtures/aapl-companyfacts.json` is a trimmed saved Company Facts snapshot for the income statement tags. `src/lib/fixtures/aapl-statements-companyfacts.json` is a saved snapshot of the standard balance sheet and cash flow facts, with the two Apple-specific intangible asset facts from the filing. Vitest reads these fixtures and makes no SEC network calls.

Expected income statement values were checked against Apple's audited Consolidated Statements of Operations:

- [Apple 2024 Form 10-K](https://www.sec.gov/Archives/edgar/data/320193/000032019324000123/aapl-20240928.htm), including FY 2022.
- [Apple 2025 Form 10-K](https://www.sec.gov/Archives/edgar/data/320193/000032019325000079/aapl-20250927.htm), including FY 2023.
- [Apple 2026 Form 10-K](https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/aapl-20260926.htm), including FY 2024 through FY 2026.

The debt selection was checked against Apple's [2025 Form 10-K](https://www.sec.gov/Archives/edgar/data/320193/000032019325000079/aapl-20250927.htm). Its September 27, 2025 balance sheet reports commercial paper of $7,979 million and current term debt of $12,350 million as separate current-liability lines, plus noncurrent term debt of $78,328 million. The short-term total is therefore $20,329 million. The `LongTermDebt` fact is $90,678 million, equal to current plus noncurrent term debt; when used as a fallback it must have the $12,350 million current portion removed.

The FY 2026 balance sheet tests check total current assets of $173,857 million, total noncurrent assets of $230,691 million, total assets of $404,548 million, total liabilities of $292,455 million, and shareholders' equity of $112,093 million. Cash flow tests check operating cash flow of $145,097 million, investing cash flow of -$17,280 million, financing cash flow of -$127,446 million, and a $371 million increase in cash. Financing cash flows include tax withholding payments related to net share settlement of equity awards (`PaymentsRelatedToTaxWithholdingForShareBasedCompensation`, returned as a negative outflow with `-0` normalized to `0`). Reconciliation tests verify exact $0 differences across FY 2022–FY 2026 for each balance sheet asset section, the equation `assets = liabilities + equity`, and all three cash flow sections plus net change in cash.

The filing tables show USD millions; divide an API USD value by 1,000,000 to compare it with a filing table.

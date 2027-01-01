# SEC EDGAR AAPL income statement

The first SEC data endpoint is limited to Apple (AAPL, CIK 0000320193) and three annual income statement values: revenue, operating income, and net income. It returns values in the SEC's native USD units. Each value includes its XBRL tag, 10-K filing details, and start/end period so the source can be checked.

## Local use

1. Add your SEC-compliant contact string as `SEC_USER_AGENT` in the ignored `.env.local` file. Do not place its value in tracked files or logs.
2. Run `vercel dev` from the project directory.
3. Request `GET http://localhost:3000/api/aapl/income-statement`.

For a deployed Vercel project, configure `SEC_USER_AGENT` as a server environment variable in the Vercel project settings. It is read by the function at request time and is not included in its JSON response.

## Selection rules

- Only USD facts from Forms 10-K and 10-K/A are considered.
- Duration facts must span 330 to 400 days, which includes Apple's 52- and 53-week fiscal years and excludes quarterly and year-to-date facts.
- The five most recent distinct period end dates determine the years. The XBRL `fy` field is not used to select or label a period.
- For each tag and period end, the latest `filed` fact is selected. Alternate standard tags are checked when Apple's preferred tag is absent for a year.
- Missing facts remain `null`; the endpoint does not fill them with zero.

## Caching and SEC access

The successful endpoint response is cached by Vercel's CDN for one day, with stale serving while it revalidates. A warm function instance also caches the parsed response for six hours, deduplicates concurrent requests, and spaces upstream requests by at least one second. A 429 response honors `Retry-After` and is not cached.

The in-memory limiter is per function instance. Without shared storage, a hard global rate cap across simultaneous cold instances is not guaranteed. The endpoint makes one Company Facts request for the fixed AAPL CIK and relies on the CDN cache for normal repeat traffic.

## Offline test data and filing checks

`src/lib/fixtures/aapl-companyfacts.json` is a trimmed saved snapshot of the SEC Company Facts response for the three supported tags. Vitest reads this fixture and makes no SEC network calls. The expected values in the tests were separately checked against Apple's audited Consolidated Statements of Operations:

- [Apple 2024 Form 10-K](https://www.sec.gov/Archives/edgar/data/320193/000032019324000123/aapl-20240928.htm), including FY 2022.
- [Apple 2025 Form 10-K](https://www.sec.gov/Archives/edgar/data/320193/000032019325000079/aapl-20250927.htm), including FY 2023.
- [Apple 2026 Form 10-K](https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/aapl-20260926.htm), including FY 2024 through FY 2026.

The filings show statement values in USD millions; the saved Company Facts values and API response use USD. Divide an API USD value by 1,000,000 to compare it with a filing's USD-million table.

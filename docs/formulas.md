# Financial statement and DCF formulas

The fictional sample-company dataset and calculation modules remain in the repository to back automated Vitest formula checks (the live user interface displays real SEC EDGAR filings only). All statement amounts in the sample data are in **USD millions**. The sample share price is in **USD per share**, and diluted shares outstanding are in **millions of shares**. The sample data stores each subtotal and total as its own number; Vitest checks those numbers against the corresponding line items.

## Sign convention

- Income, assets, liabilities, and share balances are positive amounts unless the account is a contra amount.
- Expenses such as cost of revenue, interest, and income taxes are stored as negative numbers. Income statement subtotals are sums of signed line items.
- Cash outflows, including capital expenditures, debt repayments, and dividends paid, are stored as negative numbers.
- Depreciation and amortization expense is negative on the income statement and positive on the cash flow statement as a non-cash add-back.
- Working capital changes on the cash flow statement are signed by their effect on cash: an increase in receivables uses cash, while an increase in payables provides cash.

## Income statement

- **Gross profit** = revenue + cost of revenue.
- **Operating income** = gross profit + research and development expense + selling, general, and administrative expense + depreciation and amortization expense.
- **Income before taxes** = operating income + interest expense.
- **Net income** = income before taxes + income tax expense.

## Balance sheet

- **Total current assets** = cash + accounts receivable + inventory + other current assets.
- **Total assets** = total current assets + property, plant, and equipment + other non-current assets.
- **Total current liabilities** = accounts payable + accrued liabilities + short-term debt.
- **Total liabilities** = total current liabilities + long-term debt.
- **Shareholders' equity** = common stock + retained earnings.
- **Total liabilities and equity** = total liabilities + shareholders' equity.
- **Balance sheet equation**: total assets = total liabilities + shareholders' equity.

## Cash flow statement and cross-statement checks

- **Cash change from receivables, inventory, or other current assets** = prior-year balance - current-year balance.
- **Cash change from payables or accrued liabilities** = current-year balance - prior-year balance.
- **Net change in working capital** = the sum of the five signed working capital cash changes above.
- **Cash from operations** = net income + depreciation and amortization add-back + the five working capital cash changes.
- **Cash from investing** = capital expenditures for this simplified sample.
- **Cash from financing** = short-term debt issued + short-term debt repaid + long-term debt issued + long-term debt repaid + dividends paid.
- **Net change in cash** = cash from operations + cash from investing + cash from financing.
- **Ending cash** = beginning cash + net change in cash; ending cash must equal balance sheet cash. Beginning cash must equal prior-year balance sheet cash, including the FY 2020 opening balance for FY 2021.
- **Retained earnings** = prior-year retained earnings + net income - dividends paid as a positive amount. Since dividends paid are stored as a negative cash outflow, the test subtracts their absolute value.
- **Property, plant, and equipment** = prior-year balance - capital expenditures - depreciation and amortization add-back. The sample assumes no asset disposals or other property changes and treats all sample depreciation and amortization as related to this balance.
- **Short-term debt** = prior short-term debt + short-term debt issued + short-term debt repaid.
- **Long-term debt** = prior long-term debt + long-term debt issued + long-term debt repaid.

## Terms

- **Diluted shares outstanding** estimates shares outstanding if potentially share-creating items, such as employee options, became shares. The sample reports this in millions of shares.
- **Interest expense** is the cost of borrowing and reduces pre-tax income.
- **Income taxes** are the sample company's tax expense and reduce pre-tax income to net income.
- **Capital expenditures** are cash spent to buy or improve long-lived assets. The sample records this cash outflow as a negative number.
- **Working capital** tracks selected short-term operating assets and liabilities. Their changes affect cash even when they do not immediately change net income.
- **Retained earnings** are accumulated profits kept in the company after dividends.
- **Debt** is borrowed money owed to lenders. Short-term debt is listed in current liabilities; long-term debt is listed separately.

## Financial ratios

- **Revenue growth** = current-year revenue / prior-year revenue - 1. FY 2021 is N/A because the sample has no FY 2020 income statement. A nonpositive prior-year revenue denominator is N/M.
- **Gross margin** = gross profit / revenue.
- **Operating margin** = operating income / revenue.
- **Net margin** = net income / revenue. A loss with positive revenue produces a negative margin; it is not N/M.
- **Diluted EPS** = net income in USD millions / diluted shares outstanding in millions of shares. The result is USD per share. A loss produces negative EPS.
- **Free cash flow** = net cash from operating activities + capital expenditures. Capital expenditures are stored as a negative cash outflow, and free cash flow is in USD millions.
- **Debt-to-equity** = (short-term debt + long-term debt) / total shareholders' equity.
- **Average equity** = (prior-year total shareholders' equity + current-year total shareholders' equity) / 2. FY 2021 uses the FY 2020 opening balance sheet.
- **Return on equity (ROE)** = net income / average equity.
- **Invested capital** = short-term debt + long-term debt + total shareholders' equity - cash and cash equivalents.
- **Average invested capital** = (prior-year invested capital + current-year invested capital) / 2. FY 2021 uses the FY 2020 opening balance sheet.
- **Tax rate for ROIC** = -income tax expense / income before taxes. The minus sign converts the stored negative tax expense into a positive tax rate.
- **Net operating profit after tax (NOPAT)** = operating income × (1 - tax rate).
- **Return on invested capital (ROIC)** = NOPAT / average invested capital.

Negative growth, margins, EPS, ROE, ROIC, and free cash flow remain numeric negative results when their inputs make the metric meaningful. N/M is used when a denominator is zero or unsuitable; it is also used for ROIC when pre-tax income is zero or negative or when the tax rate is outside 0% to 100%. N/A means needed prior-year data is missing.

## Market valuation

These helpers return raw numbers, `null` for unavailable or invalid inputs, or `N/M` for a trailing P/E that is not meaningful. Formatting and rounding belong in the UI. Use matching currency units for market capitalization and net income; for example, a share price in USD multiplied by diluted shares in millions produces market capitalization in USD millions.

- **Market capitalization (Market Cap)** = share price × diluted shares outstanding. Both inputs must be present, finite, and greater than zero.
- **Trailing price-to-earnings ratio (Trailing P/E)** = market capitalization / net income. A zero or negative net income returns **N/M** rather than a misleading or negative P/E. Missing or non-finite inputs, or a nonpositive market capitalization, return `null`.
- **Enterprise value (EV)** = market capitalization + total debt − cash and marketable securities. The market capitalization must be positive, and all three inputs must be present and finite. A company with more cash and marketable securities than debt can have an EV below its market capitalization.

## Discounted cash flow (DCF)

The sample DCF is valued at the end of FY 2025 and forecasts FY 2026 through FY 2030. Forecast amounts are USD millions. Rates are entered as percentages in the form and converted to decimal rates for calculations. Calculations use full JavaScript number precision; rounding is for display only.

### Forecast unlevered free cash flow

- **Forecast revenue** = prior-year revenue × (1 + revenue growth).
- **Operating income** = revenue × operating margin.
- **NOPAT** = operating income × (1 - tax rate).
- **D&A add-back** = revenue × D&A as a percent of revenue.
- **Working capital investment** = revenue × working capital investment as a percent of revenue.
- **Cash effect of working capital** = -working capital investment. A positive investment is a cash use.
- **Capital expenditures** = revenue × capex as a percent of revenue.
- **Unlevered free cash flow (UFCF)** = NOPAT + D&A add-back + cash effect of working capital - capital expenditures.

UFCF is calculated independently in the DCF model; it does not use the free cash flow shown in the financial ratios table.

### WACC and present value

- **Cost of equity** = risk-free rate + beta × equity risk premium.
- **After-tax cost of debt** = cost of debt × (1 - tax rate).
- **Market value of equity** = FY 2025 sample share price × FY 2025 diluted shares outstanding. USD per share × millions of shares gives USD millions.
- **Equity weight** = market value of equity / (market value of equity + market value of debt).
- **Debt weight** = market value of debt / (market value of equity + market value of debt).
- **WACC** = cost of equity × equity weight + after-tax cost of debt × debt weight.
- **Discount factor for year t** = 1 / (1 + WACC)^t. Each forecast cash flow is treated as received at that fiscal year-end: FY 2026 is t=1, through FY 2030 at t=5.
- **Present value of forecast cash flow** = UFCF × discount factor.

Market value of debt is an editable illustrative assumption used only for WACC weights. The default is based on FY 2025 balance-sheet debt as a proxy. The enterprise-to-equity bridge separately uses FY 2025 balance-sheet debt.

Illustrative DCF defaults are specific to each sample-company ticker. Reset restores the default set for the company currently open.

### Terminal value and share value

- **Terminal value at FY 2030** = FY 2030 UFCF × (1 + terminal growth) / (WACC - terminal growth). Terminal growth must be less than WACC.
- **Present value of terminal value** = terminal value × FY 2030 discount factor.
- **Enterprise value** = sum of the five present values of forecast UFCF + present value of terminal value.
- **Terminal value share of enterprise value** = present value of terminal value / enterprise value.
- **Equity value** = enterprise value - FY 2025 balance-sheet debt + FY 2025 cash.
- **Implied share price** = equity value / FY 2025 diluted shares outstanding.
- **Upside or downside** = implied share price / FY 2025 sample share price - 1.

The 5 × 5 sensitivity table changes WACC and terminal growth independently by -1%, -0.5%, 0%, +0.5%, and +1% from their base assumptions. A cell is N/M when its terminal growth is greater than or equal to its WACC.

### Dynamic SEC-company DCF inputs

The `/sec/:ticker` DCF tab reuses the same five-year UFCF, WACC, terminal-value, enterprise-to-equity, and sensitivity formulas. Its SEC-backed baseline uses the latest annual period:

- **Operating margin** = SEC operating income / SEC revenue.
- **Effective tax rate** = SEC income tax expense / SEC income before taxes, only when pretax income is positive and the resulting rate is between 0% and 100%. A missing fact, tax benefit, nonpositive pretax amount, or out-of-range rate remains blank.
- **D&A % of revenue** = SEC depreciation and amortization / SEC revenue.
- **CapEx % of revenue** = absolute value of the SEC negative CapEx outflow / SEC revenue.
- **Total debt** = reported short-term debt + reported long-term debt, only when both values are present.
- **Cash and marketable securities** = cash + short-term investments + noncurrent marketable securities, only when all three values are present.
- **Implied value per share** uses annual weighted-average diluted shares. The DEI cover-page `sharesOutstanding` count is not a substitute.

SEC amounts are converted from USD to USD millions for the DCF form. Ratios display as percentages. Missing inputs remain blank, not zero. Each SEC-backed input shows its XBRL source tag, annual period, filing date, and filing link. The share price and assumptions not supplied by SEC filings are user inputs and start blank.

## SEC EDGAR derived metrics

The `/sec/AAPL`, `/sec/:ticker`, and `/compare` pages read real SEC Company Facts XBRL data in exact USD. The display toggle converts amounts to **USD billions** (2 decimals, e.g., `$391.04B`) or **USD millions** (up to 2 decimals, e.g., `$391,035M`). Negative values and cash outflows are shown in parentheses.

CSV exports (RFC-4180) use the active display unit, leave missing values blank rather than `0`, guard untrusted text cells against spreadsheet formula injection, and keep real negative numeric values unprefixed so spreadsheets treat them as numbers.

Missing values (`null`) are never coerced to zero. Any metric with a missing input displays **Unavailable**. Any ratio whose denominator is zero or negative displays **Not meaningful**.

- **YoY revenue growth** = (current-year revenue − prior-year revenue) / prior-year revenue. The first displayed fiscal year has no prior year in the 5-year window, so it displays **Unavailable**.
- **Operating margin** = operating income / revenue. Measures core operating profit per dollar of sales before interest and income taxes.
- **Net profit margin** = net income / revenue. Measures bottom-line profit per dollar of sales after all expenses, interest, and income taxes. A net loss with positive revenue produces a negative percentage (for example, `-5.0%`), not **Not meaningful**.
- **Current ratio** = total current assets / total current liabilities. Formatted as a multiple with two decimal places (for example, `1.02x`). Measures short-term liquidity.
- **Total debt** = commercial paper + current term debt + noncurrent term debt.
- **Net cash / (net debt)** = (cash and cash equivalents + current marketable securities + noncurrent marketable securities) − total debt. Positive values indicate net cash; negative values (in parentheses) indicate net debt.
- **Free cash flow (FCF)** = net cash from operating activities + property, plant, and equipment purchases (CapEx).
  - *Sign note:* Because the SEC Cash Flow API already stores `propertyPlantAndEquipmentPurchases` as a **negative** cash outflow (for example, `-$9,041M` in Apple FY 2026), the formula **adds** rather than subtracts: `$145,097M + (-$9,041M) = $136,056M`. Subtracting a negative outflow would double-count CapEx in the wrong direction.

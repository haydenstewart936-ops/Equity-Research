# Sample financial statement formulas

All statement amounts in the sample data are in **USD millions**. The sample share price is in **USD per share**, and diluted shares outstanding are in **millions of shares**. The sample data stores each subtotal and total as its own number; Vitest checks those numbers against the corresponding line items.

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

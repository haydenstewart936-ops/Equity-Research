import { vi } from 'vitest'
import { secMultiCompanyStatementsSample } from '../../../src/lib/fixtures/sec-multi-company-statements-sample'

export type StatementFixtureTicker = 'WMT' | 'MSFT'

export const statementsTestUserAgent =
  'Equity Research statement test test@example.com'

export function companyTickersResponse(): Response {
  return new Response(
    JSON.stringify(secMultiCompanyStatementsSample.companyTickers),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    },
  )
}

export function secStatementsFetch(
  ticker: StatementFixtureTicker = 'WMT',
  factsResponse?: () => Response | Promise<Response>,
): typeof fetch {
  return vi.fn<typeof fetch>(async (input) => {
    const url = String(input)
    if (url.endsWith('/company_tickers.json')) return companyTickersResponse()
    if (url.includes('/companyfacts/')) {
      if (factsResponse) return factsResponse()
      return new Response(
        JSON.stringify(secMultiCompanyStatementsSample.companyFacts[ticker]),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      )
    }
    return new Response(null, { status: 404 })
  })
}

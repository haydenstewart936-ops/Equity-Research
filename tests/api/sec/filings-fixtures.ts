import { vi } from 'vitest'
import { secFilingsSample } from '../../../src/lib/fixtures/sec-filings-sample'

export const filingsTestUserAgent =
  'Equity Research filings test test@example.com'

const companyTickers = {
  '0': { cik_str: 320193, ticker: 'AAPL', title: 'Apple Inc.' },
  '1': { cik_str: 789019, ticker: 'MSFT', title: 'Microsoft Corporation' },
  '2': { cik_str: 104169, ticker: 'WMT', title: 'Walmart Inc.' },
  '3': { cik_str: 1045810, ticker: 'NVDA', title: 'NVIDIA Corporation' },
  '4': { cik_str: 19617, ticker: 'JPM', title: 'JPMorgan Chase & Co.' },
}

export interface SecFilingsFetchOptions {
  calls?: string[]
  submissionResponse?: (cik: string) => Response | Promise<Response>
}

export function secFilingsFetch(
  options: SecFilingsFetchOptions = {},
): typeof fetch {
  return vi.fn<typeof fetch>(async (input) => {
    const url = String(input)
    options.calls?.push(url)
    if (url.endsWith('/company_tickers.json')) {
      return Response.json(companyTickers)
    }

    const cikMatch = url.match(/\/submissions\/CIK(\d+)\.json$/)
    if (cikMatch) {
      const cik = cikMatch[1]
      if (options.submissionResponse) {
        return options.submissionResponse(cik)
      }
      const recent = secFilingsSample.filings.recent
      const items = recent.items.map((filingItems) =>
        Array.isArray(filingItems) ? [...filingItems] : filingItems,
      )
      return Response.json({
        ...secFilingsSample,
        cik: Number(cik),
        filings: { recent: { ...recent, items } },
      })
    }

    return new Response(null, { status: 404 })
  })
}

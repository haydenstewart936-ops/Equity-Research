import { vi } from 'vitest'
import savedMultiCompanySample from '../../../src/lib/fixtures/sec-multi-company-sample.json'

const fixture = savedMultiCompanySample as {
  companyTickers: unknown
  companyFacts: Record<string, unknown>
}

export const companyTickersResponse = () =>
  new Response(JSON.stringify(fixture.companyTickers), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })

export const companyFactsResponse = (ticker: 'WMT' | 'NVDA' = 'WMT') =>
  new Response(JSON.stringify(fixture.companyFacts[ticker]), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })

export function secFetchFor(
  factsTicker: 'WMT' | 'NVDA' = 'WMT',
  calls: string[] = [],
): typeof fetch {
  return vi.fn<typeof fetch>(async (input) => {
    const url = String(input)
    calls.push(url)
    if (url.endsWith('/company_tickers.json')) return companyTickersResponse()
    if (url.includes('/companyfacts/')) return companyFactsResponse(factsTicker)
    return new Response(null, { status: 404 })
  })
}

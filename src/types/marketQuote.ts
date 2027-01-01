export interface MarketQuoteResponse {
  ticker: string
  price: number
  change: number | null
  changePercent: number | null
  previousClose: number | null
  high: number | null
  low: number | null
  open: number | null
  asOf: string
  source: 'finnhub'
}

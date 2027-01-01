export interface SecFilingFeedItem {
  ticker: string
  cik: string
  companyName: string
  form: string
  filingDate: string
  reportDate: string | null
  primaryDocument: string
  primaryDocDescription: string | null
  items: string[] | null
  filingUrl: string
  isInsiderForm: boolean
}

export interface SecFilingsFeedResponse {
  filings: SecFilingFeedItem[]
}

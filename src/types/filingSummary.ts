export interface FilingSummaryRequest {
  filingUrl: string
  form?: string
  ticker?: string
  companyName?: string
}

export interface FilingSummaryResponse {
  filingUrl: string
  summary: string
  keyPoints: string[]
  model: string
  generatedAt: string
  source: 'gemini'
  truncated: boolean
}

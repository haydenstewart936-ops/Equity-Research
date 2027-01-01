import { describe, expect, it, vi } from 'vitest'
import {
  fetchCompanyFilings,
  fetchSecRecentFilings,
  filterCorporateFilings,
  formatFilingDateLabel,
  formatFilingSummary,
  parseSecRecentFilingsResponse,
  splitRecentFilings,
  type SecRecentFiling,
} from './secFilings'
import { SecFetchError } from './secIncomeStatement'

function makeRawFiling(overrides: Record<string, unknown> = {}) {
  return {
    ticker: 'aapl',
    cik: '0000320193',
    companyName: 'Apple Inc.',
    form: '8-k',
    filingDate: '2026-10-30',
    reportDate: '2026-10-30',
    primaryDocument: 'aapl-20261030.htm',
    primaryDocDescription: 'Current report',
    items: ['2.02', '9.01'],
    filingUrl: 'https://www.sec.gov/Archives/edgar/data/320193/0001/aapl.htm',
    isInsiderForm: false,
    ...overrides,
  }
}

describe('parseSecRecentFilingsResponse', () => {
  it('accepts { filings: [...] } and plain arrays and normalizes valid entries', () => {
    const wrapped = parseSecRecentFilingsResponse({
      filings: [makeRawFiling()],
    })
    const plain = parseSecRecentFilingsResponse([makeRawFiling()])

    expect(wrapped).toEqual(plain)
    expect(wrapped?.filings).toHaveLength(1)
    expect(wrapped?.filings[0]).toEqual({
      ticker: 'AAPL',
      cik: '0000320193',
      companyName: 'Apple Inc.',
      form: '8-K',
      filingDate: '2026-10-30',
      reportDate: '2026-10-30',
      primaryDocument: 'aapl-20261030.htm',
      primaryDocDescription: 'Current report',
      items: ['2.02', '9.01'],
      filingUrl: 'https://www.sec.gov/Archives/edgar/data/320193/0001/aapl.htm',
      isInsiderForm: false,
    })
  })

  it('rejects non-sec.gov or non-https filing URLs while keeping safe sec.gov entries', () => {
    const parsed = parseSecRecentFilingsResponse({
      filings: [
        makeRawFiling({
          ticker: 'SAFE1',
          filingUrl: 'https://sec.gov/Archives/edgar/data/1/a.htm',
        }),
        makeRawFiling({
          ticker: 'HTTP',
          filingUrl: 'http://www.sec.gov/Archives/edgar/data/1/a.htm',
        }),
        makeRawFiling({
          ticker: 'EVIL',
          filingUrl: 'https://sec.gov.evil.example/data/1/a.htm',
        }),
        makeRawFiling({
          ticker: 'JS',
          filingUrl: 'javascript:alert(1)',
        }),
      ],
    })

    expect(parsed?.filings.map((f) => f.ticker)).toEqual(['SAFE1'])
  })

  it('handles missing optional fields cleanly and drops malformed entries', () => {
    const parsed = parseSecRecentFilingsResponse({
      filings: [
        {
          ticker: 'MSFT',
          cik: '0000789019',
          companyName: 'Microsoft Corporation',
          form: '10-Q',
          filingDate: '2026-10-28',
          primaryDocument: 'msft-10q.htm',
          filingUrl: 'https://www.sec.gov/Archives/edgar/data/789019/msft.htm',
          isInsiderForm: false,
        },
        {
          ticker: 'BAD',
          cik: '0000000001',
          companyName: 'Missing Flag Co',
          form: '10-K',
          filingDate: '2026-09-30',
          primaryDocument: 'bad.htm',
          filingUrl: 'https://www.sec.gov/Archives/edgar/data/1/bad.htm',
        },
        null,
      ],
    })

    expect(parsed?.filings).toHaveLength(1)
    expect(parsed?.filings[0].reportDate).toBeNull()
    expect(parsed?.filings[0].primaryDocDescription).toBeNull()
    expect(parsed?.filings[0].items).toBeNull()
  })

  it('returns null for unexpected top-level payloads', () => {
    expect(parseSecRecentFilingsResponse(null)).toBeNull()
    expect(parseSecRecentFilingsResponse({ items: [] })).toBeNull()
    expect(parseSecRecentFilingsResponse('not-json')).toBeNull()
  })
})

describe('splitRecentFilings and filterCorporateFilings', () => {
  const sampleFilings: SecRecentFiling[] = [
    {
      ticker: 'AAPL',
      cik: '0000320193',
      companyName: 'Apple Inc.',
      form: '10-K',
      filingDate: '2026-11-01',
      reportDate: '2026-09-26',
      primaryDocument: 'aapl-10k.htm',
      primaryDocDescription: 'Annual report',
      items: null,
      filingUrl: 'https://www.sec.gov/Archives/edgar/data/320193/10k.htm',
      isInsiderForm: false,
    },
    {
      ticker: 'MSFT',
      cik: '0000789019',
      companyName: 'Microsoft Corporation',
      form: '10-Q/A',
      filingDate: '2026-10-28',
      reportDate: '2026-09-30',
      primaryDocument: 'msft-10qa.htm',
      primaryDocDescription: 'Quarterly amendment',
      items: null,
      filingUrl: 'https://www.sec.gov/Archives/edgar/data/789019/10qa.htm',
      isInsiderForm: false,
    },
    {
      ticker: 'WMT',
      cik: '0000104169',
      companyName: 'Walmart Inc.',
      form: '8-K',
      filingDate: '2026-11-05',
      reportDate: '2026-11-05',
      primaryDocument: 'wmt-8k.htm',
      primaryDocDescription: null,
      items: ['2.02', '9.01'],
      filingUrl: 'https://www.sec.gov/Archives/edgar/data/104169/8k.htm',
      isInsiderForm: false,
    },
    {
      ticker: 'NVDA',
      cik: '0001045810',
      companyName: 'NVIDIA Corp.',
      form: '4',
      filingDate: '2026-11-03',
      reportDate: null,
      primaryDocument: 'form4.xml',
      primaryDocDescription: 'Statement of changes in beneficial ownership',
      items: null,
      filingUrl: 'https://www.sec.gov/Archives/edgar/data/1045810/f4.xml',
      isInsiderForm: true,
    },
    {
      ticker: 'JPM',
      cik: '0000019617',
      companyName: 'JPMorgan Chase & Co.',
      form: '4/A',
      filingDate: '2026-11-04',
      reportDate: null,
      primaryDocument: 'form4a.xml',
      primaryDocDescription: null,
      items: null,
      filingUrl: 'https://www.sec.gov/Archives/edgar/data/19617/f4a.xml',
      isInsiderForm: true,
    },
  ]

  it('splits insider Form 4/4A filings from corporate filings and sorts newest first', () => {
    const { corporateFilings, insiderFilings } =
      splitRecentFilings(sampleFilings)

    expect(corporateFilings.map((f) => `${f.ticker}:${f.form}`)).toEqual([
      'WMT:8-K',
      'AAPL:10-K',
      'MSFT:10-Q/A',
    ])
    expect(insiderFilings.map((f) => `${f.ticker}:${f.form}`)).toEqual([
      'JPM:4/A',
      'NVDA:4',
    ])
  })

  it('filters corporate filings by form including amendments', () => {
    const { corporateFilings } = splitRecentFilings(sampleFilings)

    expect(filterCorporateFilings(corporateFilings, 'ALL')).toHaveLength(3)
    expect(
      filterCorporateFilings(corporateFilings, '8-K').map((f) => f.ticker),
    ).toEqual(['WMT'])
    expect(
      filterCorporateFilings(corporateFilings, '10-Q').map((f) => f.form),
    ).toEqual(['10-Q/A'])
    expect(
      filterCorporateFilings(corporateFilings, '10-K').map((f) => f.ticker),
    ).toEqual(['AAPL'])
  })

  it('formats dates and filing summaries without inventing missing values', () => {
    expect(formatFilingDateLabel('2026-11-05')).toBe('Nov 5, 2026')
    expect(formatFilingSummary(sampleFilings[0])).toBe('Annual report')
    expect(formatFilingSummary(sampleFilings[2])).toBe('Items 2.02, 9.01')
    expect(formatFilingSummary(sampleFilings[4])).toBe('form4a.xml')
  })
})

describe('fetchSecRecentFilings', () => {
  it('returns parsed filings on HTTP 200', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ filings: [makeRawFiling()] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    const result = await fetchSecRecentFilings({ fetchImpl })
    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/sec/recent-filings',
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    )
    expect(result.filings).toHaveLength(1)
  })

  it('fetches and parses market-wide SEC filings with the market scope', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          filings: [
            makeRawFiling({
              ticker: 'msft',
              form: '10-q',
              filingDate: '2026-10-28',
            }),
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    const result = await fetchSecRecentFilings({
      fetchImpl,
      scope: 'market',
    })

    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/sec/recent-filings?scope=market',
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    )
    expect(result.filings).toHaveLength(1)
    expect(result.filings[0]).toMatchObject({
      ticker: 'MSFT',
      form: '10-Q',
      filingDate: '2026-10-28',
    })
  })

  it('handles 429 rate-limit with Retry-After header', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ error: 'Rate limit exceeded' }), {
        status: 429,
        headers: { 'Retry-After': '12' },
      }),
    )

    try {
      await fetchSecRecentFilings({ fetchImpl })
      expect.unreachable('Expected fetchSecRecentFilings to throw')
    } catch (error) {
      expect(error).toBeInstanceOf(SecFetchError)
      const secError = error as SecFetchError
      expect(secError.kind).toBe('rate-limit')
      expect(secError.status).toBe(429)
      expect(secError.retryAfterSeconds).toBe(12)
      expect(secError.message).toBe('Rate limit exceeded')
    }
  })

  it('handles 404, invalid JSON, malformed shape, and network failures calmly', async () => {
    const notFound = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('', { status: 404 }))
    await expect(fetchSecRecentFilings({ fetchImpl: notFound })).rejects.toMatchObject({
      kind: 'http',
      status: 404,
    })

    const badJson = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('<html>oops</html>', { status: 200 }))
    await expect(fetchSecRecentFilings({ fetchImpl: badJson })).rejects.toMatchObject({
      kind: 'invalid-response',
      status: 200,
    })

    const badShape = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ unexpected: true }), { status: 200 }))
    await expect(fetchSecRecentFilings({ fetchImpl: badShape })).rejects.toMatchObject({
      kind: 'invalid-response',
    })

    const offline = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(fetchSecRecentFilings({ fetchImpl: offline })).rejects.toMatchObject({
      kind: 'network',
    })
  })
})

describe('fetchCompanyFilings', () => {
  it('normalizes and encodes tickers and passes optional form and limit query params', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ filings: [makeRawFiling({ ticker: 'BRK.B' })] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    const result = await fetchCompanyFilings(' brk.b ', {
      fetchImpl,
      form: '10-K',
      limit: 10,
    })

    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/sec/BRK.B/filings?form=10-K&limit=10',
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    )
    expect(result.filings[0].ticker).toBe('BRK.B')
  })

  it('omits empty form and non-positive limit query params', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ filings: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    await fetchCompanyFilings('AAPL', { fetchImpl, form: '  ', limit: 0 })
    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/sec/AAPL/filings',
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    )
  })

  it('rejects invalid ticker symbols before making a network request', async () => {
    const fetchImpl = vi.fn<typeof fetch>()
    await expect(fetchCompanyFilings('bad!', { fetchImpl })).rejects.toMatchObject({
      kind: 'http',
      status: 400,
    })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('handles 429 retry-after and malformed responses', async () => {
    const rateLimited = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ error: 'Too many requests' }), {
        status: 429,
        headers: { 'Retry-After': '8' },
      }),
    )
    await expect(
      fetchCompanyFilings('MSFT', { fetchImpl: rateLimited }),
    ).rejects.toMatchObject({
      kind: 'rate-limit',
      status: 429,
      retryAfterSeconds: 8,
      message: 'Too many requests',
    })

    const badPayload = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ wrong: true }), { status: 200 }),
    )
    await expect(
      fetchCompanyFilings('MSFT', { fetchImpl: badPayload }),
    ).rejects.toMatchObject({
      kind: 'invalid-response',
    })

    const badJson = vi.fn<typeof fetch>().mockResolvedValue(
      new Response('<html>502</html>', { status: 200 }),
    )
    await expect(
      fetchCompanyFilings('MSFT', { fetchImpl: badJson }),
    ).rejects.toMatchObject({
      kind: 'invalid-response',
    })
  })
})

import { describe, expect, it, vi } from 'vitest'
import { secFilingsSample } from './fixtures/sec-filings-sample'
import {
  createCachedSecFilingsFeedClient,
  filterSecFilings,
  parseSecSubmissionsFilings,
  SecFilingsFeedRateLimitError,
  type SecFilingsCompany,
} from './secFilingsFeed'

const walmart: SecFilingsCompany = {
  ticker: 'wmt',
  cik: '0000104169',
  companyName: 'Walmart Inc.',
}

type TestSubmissions = {
  cik: string
  filings: {
    recent: {
      accessionNumber: string[]
      filingDate: string[]
      form: string[]
      primaryDocument: string[]
      reportDate?: string[]
      primaryDocDescription?: string[]
      items?: Array<string | string[]>
    }
  }
}

function mutableSample(): TestSubmissions {
  return JSON.parse(JSON.stringify(secFilingsSample)) as TestSubmissions
}

describe('parseSecSubmissionsFilings', () => {
  it('filters supported forms, sorts newest first, and builds safe filing links', () => {
    const submissions = mutableSample()
    submissions.filings.recent.filingDate[1] = '2026-03-14'
    const filings = parseSecSubmissionsFilings(submissions, walmart)

    expect(filings.map((filing) => filing.form)).toEqual([
      '8-K',
      '10-K',
      '4',
      '4/A',
      '10-Q/A',
      '8-K/A',
    ])
    expect(filings[0].filingDate).toBe('2026-03-14')
    expect(filings[0].ticker).toBe('WMT')
    expect(filings[0].filingUrl).toBe(
      'https://www.sec.gov/Archives/edgar/data/104169/000010416926000054/wmt-20260310.htm',
    )
    expect(filings.find((filing) => filing.form === '4')?.filingUrl).toContain(
      '/xslF345X05/wmt-20260309.xml',
    )
    expect(filings.filter((filing) => filing.isInsiderForm)).toHaveLength(2)
    expect(filings.find((filing) => filing.form === '8-K')?.items).toEqual([
      '2.02',
      '9.01',
    ])
    expect(filings.find((filing) => filing.form === '8-K/A')?.items).toEqual([
      '8.01',
    ])
    expect(filings.find((filing) => filing.form === '4')?.items).toBeNull()
  })

  it('fills missing optional parallel arrays with null metadata', () => {
    const submissions = mutableSample()
    delete submissions.filings.recent.reportDate
    delete submissions.filings.recent.primaryDocDescription
    delete submissions.filings.recent.items

    const filings = parseSecSubmissionsFilings(submissions, walmart)
    expect(filings[0]).toMatchObject({
      reportDate: null,
      primaryDocDescription: null,
      items: null,
    })
  })

  it('accepts empty optional values and rejects unsafe primary-document paths', () => {
    const submissions = mutableSample()
    submissions.filings.recent.primaryDocument[2] = '../private.xml'
    submissions.filings.recent.primaryDocument[3] = 'folder/%2e%2e/unsafe.xml'
    const filings = parseSecSubmissionsFilings(submissions, walmart)

    expect(filings.some((filing) => filing.form === '4')).toBe(false)
    expect(filings.some((filing) => filing.form === '4/A')).toBe(false)
    expect(filings.find((filing) => filing.form === '10-K')?.reportDate).toBe(
      '2026-01-31',
    )
    expect(filings.find((filing) => filing.form === '10-K')?.items).toBeNull()
  })

  it('rejects submissions for a different CIK and unsafe company identity', () => {
    expect(() =>
      parseSecSubmissionsFilings(
        { ...secFilingsSample, cik: '0000000001' },
        walmart,
      ),
    ).toThrow('SEC returned invalid company submissions.')
    expect(() =>
      parseSecSubmissionsFilings(secFilingsSample, {
        ...walmart,
        companyName: '   ',
      }),
    ).toThrow('SEC returned invalid company submissions.')
  })

  it('applies exact form filters and result limits', () => {
    const filings = parseSecSubmissionsFilings(secFilingsSample, walmart)
    expect(filterSecFilings(filings, { form: '4', limit: 1 })).toHaveLength(1)
    expect(filterSecFilings(filings, { form: '4', limit: 1 })[0].form).toBe('4')
    expect(filterSecFilings(filings, { limit: 2 })).toHaveLength(2)
  })
})

describe('createCachedSecFilingsFeedClient', () => {
  it('sends the configured user agent and timeout signal, then reuses warm cache', async () => {
    let now = 1_000
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => Response.json(secFilingsSample))
    const load = createCachedSecFilingsFeedClient({
      fetchImpl,
      now: () => now,
      minUpstreamIntervalMs: 0,
      cacheTtlMs: 500,
    })

    await load('Research test contact@example.com', walmart.cik)
    await load('Research test contact@example.com', walmart.cik)

    expect(fetchImpl).toHaveBeenCalledOnce()
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://data.sec.gov/submissions/CIK0000104169.json',
      expect.objectContaining({
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Research test contact@example.com',
        },
        signal: expect.any(AbortSignal),
      }),
    )

    now += 501
    await load('Research test contact@example.com', walmart.cik)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('fails fast during the 429 cooldown and retries after it expires', async () => {
    let now = 10_000
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(null, {
          status: 429,
          headers: { 'Retry-After': '12' },
        }),
      )
      .mockImplementationOnce(async () => Response.json(secFilingsSample))
    const load = createCachedSecFilingsFeedClient({
      fetchImpl,
      now: () => now,
      minUpstreamIntervalMs: 0,
    })

    await expect(
      load('Research test contact@example.com', walmart.cik),
    ).rejects.toMatchObject({
      name: 'SecFilingsFeedRateLimitError',
      retryAfterSeconds: 12,
    })
    await expect(
      load('Research test contact@example.com', walmart.cik),
    ).rejects.toBeInstanceOf(SecFilingsFeedRateLimitError)
    expect(fetchImpl).toHaveBeenCalledOnce()

    now += 12_000
    await expect(
      load('Research test contact@example.com', walmart.cik),
    ).resolves.toBeDefined()
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })
})

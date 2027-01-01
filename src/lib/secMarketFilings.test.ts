import { describe, expect, it, vi } from 'vitest'
import type { SecCompanyTickerDirectory } from './secMultiCompany'
import {
  createCachedSecMarketFilingsClient,
  parseSecMarketFilingsAtom,
  safeSecArchiveUrl,
  SecMarketFilingsRateLimitError,
} from './secMarketFilings'

const userAgent = 'Research contact@example.com'

const directory: SecCompanyTickerDirectory = {
  companies: [
    { ticker: 'AAPL', cik: '0000000321', title: 'Apple & Company, Inc.' },
    { ticker: 'MSFT', cik: '0000000789', title: 'Microsoft Corp.' },
  ],
  lookup: () => null,
}

function atomEntry(options: {
  form: string
  title: string
  cik: string
  date: string
  file?: string
  summary?: string
}): string {
  const accession = `${options.cik.replace(/^0+/, '')}000000000001`
  return `<entry>
    <title>${options.title}</title>
    <category term="${options.form}"/>
    <link rel="alternate" type="text/html" href="https://www.sec.gov/Archives/edgar/data/${options.cik}/${accession}/${options.file ?? 'index.htm'}"/>
    <updated>${options.date}T12:00:00-04:00</updated>
    <summary type="html">${options.summary ?? ''}</summary>
  </entry>`
}

function atomFeed(): string {
  return `<feed xmlns="http://www.w3.org/2005/Atom">
    ${atomEntry({
      form: '8-K',
      title: '8-K - Apple &amp; Company, Inc. (0000000321) (Filer)',
      cik: '321',
      date: '2026-03-03',
      file: 'aapl-8k.htm',
      summary: 'Accession Number: 1&lt;br/&gt;Filing Date: 2026-03-04',
    })}
    ${atomEntry({
      form: '10-Q',
      title: '10-Q - Microsoft Corp. (0000000789) (Filer)',
      cik: '789',
      date: '2026-03-02',
      file: 'msft-10q.htm',
    })}
    ${atomEntry({
      form: '10-K',
      title: '10-K - Apple &amp; Company, Inc. (0000000321) (Filer)',
      cik: '321',
      date: '2026-02-01',
      file: 'aapl-10k.htm',
    })}
    ${atomEntry({
      form: '4',
      title: '4 - Apple &amp; Company, Inc. (0000000321) (Filer)',
      cik: '321',
      date: '2026-03-01',
      file: 'form4.xml',
    })}
    ${atomEntry({
      form: '4/A',
      title: '4/A - Apple &amp; Company, Inc. (0000000321) (Filer)',
      cik: '321',
      date: '2026-02-28',
      file: 'form4-amendment.xml',
    })}
    ${atomEntry({
      form: '8-K',
      title: '8-K - Private Filer &amp; Sons (0000000999) (Filer)',
      cik: '999',
      date: '2026-03-05',
      file: 'private.htm',
    })}
    <entry>
      <title>8-K - Unsafe Filer (0000000321) (Filer)</title>
      <link rel="alternate" href="http://www.sec.gov/Archives/edgar/data/321/000000000001/unsafe.htm"/>
      <updated>2026-03-06T12:00:00Z</updated>
    </entry>
    <entry>
      <title>10-Q - Traversal Filer (0000000321) (Filer)</title>
      <link rel="alternate" href="https://www.sec.gov/Archives/edgar/data/321/%2e%2e/unsafe.htm"/>
      <updated>2026-03-06T12:00:00Z</updated>
    </entry>
  </feed>`
}

describe('parseSecMarketFilingsAtom', () => {
  it('parses supported forms, decodes entities, pads CIKs, matches tickers, and sorts newest first', () => {
    const filings = parseSecMarketFilingsAtom(atomFeed(), directory)

    expect(filings.map((filing) => filing.form)).toEqual([
      '8-K',
      '10-Q',
      '4',
      '4/A',
      '10-K',
    ])
    expect(filings[0]).toMatchObject({
      ticker: 'AAPL',
      cik: '0000000321',
      companyName: 'Apple & Company, Inc.',
      filingDate: '2026-03-04',
      primaryDocument: 'aapl-8k.htm',
      reportDate: null,
      primaryDocDescription: null,
      items: null,
      isInsiderForm: false,
    })
    expect(filings.find((filing) => filing.form === '10-Q')).toMatchObject({
      ticker: 'MSFT',
      cik: '0000000789',
      filingDate: '2026-03-02',
    })
    expect(filings.find((filing) => filing.form === '4')).toMatchObject({
      items: null,
      isInsiderForm: true,
    })
    expect(filings.find((filing) => filing.form === '4/A')).toMatchObject({
      items: null,
      isInsiderForm: true,
    })
    expect(filings.every((filing) => filing.filingUrl.startsWith('https://www.sec.gov/Archives/edgar/data/'))).toBe(true)
  })

  it('can include an unmatched filer without inventing a ticker', () => {
    const filings = parseSecMarketFilingsAtom(atomFeed(), directory, {
      knownOnly: false,
    })
    const privateFiler = filings.find((filing) => filing.cik === '0000000999')

    expect(privateFiler).toMatchObject({
      ticker: '',
      companyName: 'Private Filer & Sons',
      cik: '0000000999',
    })
  })

  it('rejects unsafe archive links and malformed feeds', () => {
    expect(
      safeSecArchiveUrl(
        'https://www.sec.gov/Archives/edgar/data/321/000001/file.htm',
      ),
    ).toBe('https://www.sec.gov/Archives/edgar/data/321/000001/file.htm')
    expect(
      safeSecArchiveUrl(
        'https://www.sec.gov/Archives/edgar/data/321/%2e%2e/file.htm',
      ),
    ).toBeNull()
    expect(
      safeSecArchiveUrl('https://example.com/Archives/edgar/data/321/file.htm'),
    ).toBeNull()

    expect(() => parseSecMarketFilingsAtom('<feed><entry>', directory)).toThrow(
      'SEC returned invalid Atom feed.',
    )
  })
})

describe('createCachedSecMarketFilingsClient', () => {
  it('uses the SEC directory, sends the user agent, and caches parsed feed entries', async () => {
    let now = 1_000
    const loadDirectory = vi.fn(async () => directory)
    const fetchImpl = vi.fn<typeof fetch>(async (input, init) => {
      expect(String(input)).toBe(
        'https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=10-K&owner=include&count=40&output=atom',
      )
      expect(init?.headers).toMatchObject({ 'User-Agent': userAgent })
      expect(init?.signal).toBeInstanceOf(AbortSignal)
      return new Response(atomFeed())
    })
    const load = createCachedSecMarketFilingsClient({
      fetchImpl,
      loadDirectory,
      now: () => now,
      minUpstreamIntervalMs: 0,
      cacheTtlMs: 500,
    })
    const options = { form: '10-K' as const }

    const [first, concurrent] = await Promise.all([
      load(userAgent, options),
      load(userAgent, options),
    ])
    expect(first).toEqual(concurrent)
    expect(first.map((filing) => filing.form)).toEqual(['10-K'])
    expect(fetchImpl).toHaveBeenCalledOnce()
    expect(loadDirectory).toHaveBeenCalledOnce()

    await load(userAgent, options)
    expect(fetchImpl).toHaveBeenCalledOnce()

    now += 501
    await load(userAgent, options)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('spaces the four upstream feed requests by at least one second', async () => {
    let now = 10_000
    const waits: number[] = []
    const requestTimes: number[] = []
    const feedTypes: string[] = []
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      requestTimes.push(now)
      feedTypes.push(new URL(String(input)).searchParams.get('type') ?? '')
      return new Response(atomFeed())
    })
    const load = createCachedSecMarketFilingsClient({
      fetchImpl,
      loadDirectory: async () => directory,
      now: () => now,
      sleep: async (milliseconds) => {
        waits.push(milliseconds)
        now += milliseconds
      },
    })

    const filings = await load(userAgent)

    expect(fetchImpl).toHaveBeenCalledTimes(4)
    expect(feedTypes).toEqual(['10-K', '10-Q', '8-K', '4'])
    expect(waits).toEqual([1000, 1000, 1000])
    expect(requestTimes.slice(1).every((time, index) => time - requestTimes[index] >= 1000)).toBe(true)
    expect(filings.map((filing) => filing.form)).toEqual([
      '8-K',
      '10-Q',
      '4',
      '4/A',
      '10-K',
    ])
  })

  it('fails fast during a 429 cooldown and retries after Retry-After', async () => {
    let now = 20_000
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(null, {
          status: 429,
          headers: { 'Retry-After': '12' },
        }),
      )
      .mockResolvedValueOnce(new Response(atomFeed()))
    const load = createCachedSecMarketFilingsClient({
      fetchImpl,
      loadDirectory: async () => directory,
      now: () => now,
      minUpstreamIntervalMs: 0,
    })
    const options = { form: '10-K' as const }

    await expect(load(userAgent, options)).rejects.toMatchObject({
      name: 'SecMarketFilingsRateLimitError',
      retryAfterSeconds: 12,
    })
    await expect(load(userAgent, options)).rejects.toBeInstanceOf(
      SecMarketFilingsRateLimitError,
    )
    expect(fetchImpl).toHaveBeenCalledOnce()

    now += 12_000
    await expect(load(userAgent, options)).resolves.toHaveLength(1)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })
})

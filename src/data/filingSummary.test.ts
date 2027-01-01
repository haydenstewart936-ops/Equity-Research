import { describe, expect, it, vi } from 'vitest'
import {
  FilingSummaryError,
  summarizeFiling,
} from './filingSummary'

const filingUrl =
  'https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/aapl-20260926.htm'

const validPayload = {
  filingUrl,
  summary: 'Revenue increased year over year.',
  keyPoints: ['Revenue was $100 million.'],
  model: 'gemini-2.5-flash',
  generatedAt: '2027-01-01T12:00:00.000Z',
  source: 'gemini',
  truncated: false,
}

describe('summarizeFiling', () => {
  it('posts the filing details and validates a well-formed summary response', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json(validPayload))

    await expect(
      summarizeFiling(
        {
          filingUrl,
          form: '10-K',
          ticker: 'AAPL',
          companyName: 'Apple Inc.',
        },
        { fetchImpl },
      ),
    ).resolves.toEqual({
      summary: 'Revenue increased year over year.',
      keyPoints: ['Revenue was $100 million.'],
      truncated: false,
      generatedAt: '2027-01-01T12:00:00.000Z',
      model: 'gemini-2.5-flash',
    })

    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/sec/summarize-filing',
      expect.objectContaining({
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          filingUrl,
          form: '10-K',
          ticker: 'AAPL',
          companyName: 'Apple Inc.',
        }),
      }),
    )
  })

  it('rejects unsafe SEC filing URLs before making a request', async () => {
    const fetchImpl = vi.fn<typeof fetch>()
    const unsafeUrls = [
      'https://evil.example/Archives/edgar/data/1/file.htm',
      'http://www.sec.gov/Archives/edgar/data/1/file.htm',
      'https://www.sec.gov/Archives/edgar/data/1/../file.htm',
      'https://www.sec.gov/Archives/edgar/1/file.htm',
      'https://user@www.sec.gov/Archives/edgar/data/1/file.htm',
      'https://www.sec.gov:443/Archives/edgar/data/1/file.htm',
    ]

    for (const unsafeUrl of unsafeUrls) {
      await expect(
        summarizeFiling({ filingUrl: unsafeUrl }, { fetchImpl }),
      ).rejects.toMatchObject({
        name: 'FilingSummaryError',
        kind: 'invalid',
      })
    }
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('maps a missing server configuration to an unconfigured error', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 503 }))

    await expect(
      summarizeFiling({ filingUrl }, { fetchImpl }),
    ).rejects.toMatchObject({
      name: 'FilingSummaryError',
      kind: 'unconfigured',
      status: 503,
    })
  })

  it('maps 429 and Retry-After to a rate-limit error', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(null, {
        status: 429,
        headers: { 'Retry-After': '12' },
      }),
    )

    await expect(
      summarizeFiling({ filingUrl }, { fetchImpl }),
    ).rejects.toMatchObject({
      name: 'FilingSummaryError',
      kind: 'rate-limit',
      status: 429,
      retryAfterSeconds: 12,
    })
  })

  it('reports malformed JSON and invalid response shapes as invalid', async () => {
    const malformedJson = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('{bad json'))
    const invalidShape = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ summary: 42 }))

    await expect(
      summarizeFiling({ filingUrl }, { fetchImpl: malformedJson }),
    ).rejects.toMatchObject({ kind: 'invalid' })
    await expect(
      summarizeFiling({ filingUrl }, { fetchImpl: invalidShape }),
    ).rejects.toBeInstanceOf(FilingSummaryError)
  })

  it('classifies fetch failures as network errors', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error('private upstream detail'))

    await expect(
      summarizeFiling({ filingUrl }, { fetchImpl }),
    ).rejects.toMatchObject({
      name: 'FilingSummaryError',
      kind: 'network',
    })
  })
})

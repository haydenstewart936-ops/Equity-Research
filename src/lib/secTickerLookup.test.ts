import { describe, expect, it } from 'vitest'
import sampleCompanyTickers from './fixtures/company-tickers-sample.json'
import {
  createSecTickerLookup,
  normalizeTicker,
} from './secTickerLookup'

const lookupTicker = createSecTickerLookup(sampleCompanyTickers)

describe('normalizeTicker', () => {
  it('trims surrounding whitespace and uppercases ticker symbols', () => {
    expect(normalizeTicker('  msft\t')).toBe('MSFT')
  })

  it('allows simple tickers and class-share dot or hyphen forms', () => {
    expect(normalizeTicker('AAPL')).toBe('AAPL')
    expect(normalizeTicker('BRK.B')).toBe('BRK.B')
    expect(normalizeTicker('BRK-B')).toBe('BRK-B')
  })

  it.each([
    '',
    '   ',
    'AAPL MSFT',
    '../AAPL',
    'AAPL/../../etc',
    'AAPL!',
    'AAPL..B',
    'AAPL-B-C',
    'ABCDEFGHIJK',
    'éAPL',
    null,
    123,
  ])('rejects invalid ticker input %j', (input) => {
    expect(normalizeTicker(input)).toBeNull()
  })
})

describe('createSecTickerLookup', () => {
  it('returns a zero-padded CIK and title for a known ticker', () => {
    expect(lookupTicker('AAPL')).toEqual({ cik: '0000320193', title: 'Apple Inc.' })
  })

  it('looks up lowercase and whitespace-padded tickers', () => {
    expect(lookupTicker(' msft ')).toEqual({
      cik: '0000789019',
      title: 'Microsoft Corporation',
    })
  })

  it('matches dot and hyphen class-share spellings in either direction', () => {
    expect(lookupTicker('brk.b')).toEqual({
      cik: '0001067983',
      title: 'Berkshire Hathaway Inc.',
    })

    const dotSpellingLookup = createSecTickerLookup({
      '0': {
        cik_str: 1067983,
        ticker: 'BRK.B',
        title: 'Berkshire Hathaway Inc.',
      },
    })

    expect(dotSpellingLookup('BRK-B')).toEqual({
      cik: '0001067983',
      title: 'Berkshire Hathaway Inc.',
    })
  })

  it('returns null when a valid ticker is absent', () => {
    expect(lookupTicker('AMZN')).toBeNull()
  })

  it('returns null for rejected ticker input or malformed company data', () => {
    expect(lookupTicker('../AAPL')).toBeNull()
    expect(createSecTickerLookup(null)('AAPL')).toBeNull()
    expect(
      createSecTickerLookup({
        '0': { cik_str: 0, ticker: 'AAPL', title: 'Apple Inc.' },
      })('AAPL'),
    ).toBeNull()
  })

  it('prefers an exact spelling when dot and hyphen entries conflict', () => {
    const ambiguousLookup = createSecTickerLookup({
      '0': { cik_str: 100, ticker: 'BRK.B', title: 'First Company' },
      '1': { cik_str: 200, ticker: 'BRK-B', title: 'Second Company' },
    })

    expect(ambiguousLookup('BRK.B')).toEqual({
      cik: '0000000100',
      title: 'First Company',
    })
    expect(ambiguousLookup('BRK-B')).toEqual({
      cik: '0000000200',
      title: 'Second Company',
    })
  })
})

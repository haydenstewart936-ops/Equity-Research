import { describe, expect, it } from 'vitest'
import { loadCompanyByTicker } from './companyLoader'
import { searchSampleCompanies } from './companySearch'
import { sampleCompanies } from './sampleCompanies'

describe('searchSampleCompanies', () => {
  it('matches a partial company name without regard to case', () => {
    expect(searchSampleCompanies('cedar vale').map((company) => company.ticker)).toEqual(['CVFD'])
  })

  it('matches a ticker without regard to case', () => {
    expect(searchSampleCompanies('khrb').map((company) => company.name)).toEqual([
      'Kestrel Harbor Robotics, Inc.',
    ])
  })

  it('returns all companies for an empty or whitespace-only query', () => {
    expect(searchSampleCompanies('')).toHaveLength(3)
    expect(searchSampleCompanies('   ')).toHaveLength(3)
  })

  it('returns an empty list when there are no matches', () => {
    expect(searchSampleCompanies('No Such Company')).toEqual([])
  })

  for (const company of sampleCompanies) {
    it(`loads ${company.ticker} asynchronously by ticker`, async () => {
      await expect(loadCompanyByTicker(company.ticker.toLowerCase())).resolves.toBe(company)
    })
  }

  it('returns null for an unknown company ticker', async () => {
    await expect(loadCompanyByTicker('NOPE')).resolves.toBeNull()
  })
})

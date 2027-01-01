import { describe, expect, it } from 'vitest'
import {
  calculateEnterpriseValue,
  calculateMarketCap,
  calculateTrailingPe,
} from './marketValuation'

describe('calculateMarketCap', () => {
  it('multiplies share price by diluted shares', () => {
    expect(calculateMarketCap(50, 20)).toBe(1_000)
  })

  it('returns null for missing, non-finite, zero, or negative inputs', () => {
    expect(calculateMarketCap(null, 20)).toBeNull()
    expect(calculateMarketCap(50, undefined)).toBeNull()
    expect(calculateMarketCap(Number.NaN, 20)).toBeNull()
    expect(calculateMarketCap(50, Number.POSITIVE_INFINITY)).toBeNull()
    expect(calculateMarketCap(0, 20)).toBeNull()
    expect(calculateMarketCap(-1, 20)).toBeNull()
    expect(calculateMarketCap(50, 0)).toBeNull()
    expect(calculateMarketCap(50, -20)).toBeNull()
  })
})

describe('calculateTrailingPe', () => {
  it('divides market capitalization by positive net income', () => {
    expect(calculateTrailingPe(1_000, 100)).toBe(10)
  })

  it('returns N/M for negative or zero net income', () => {
    expect(calculateTrailingPe(1_000, -100)).toBe('N/M')
    expect(calculateTrailingPe(1_000, 0)).toBe('N/M')
  })

  it('returns null for missing, non-finite, or nonpositive market cap', () => {
    expect(calculateTrailingPe(null, 100)).toBeNull()
    expect(calculateTrailingPe(1_000, undefined)).toBeNull()
    expect(calculateTrailingPe(Number.NaN, 100)).toBeNull()
    expect(calculateTrailingPe(1_000, Number.POSITIVE_INFINITY)).toBeNull()
    expect(calculateTrailingPe(0, 100)).toBeNull()
    expect(calculateTrailingPe(-1, 100)).toBeNull()
  })
})

describe('calculateEnterpriseValue', () => {
  it('adds debt and subtracts cash and marketable securities', () => {
    expect(calculateEnterpriseValue(1_000, 200, 50)).toBe(1_150)
  })

  it('returns less than market cap for a net-cash company', () => {
    expect(calculateEnterpriseValue(1_000, 100, 300)).toBe(800)
  })

  it('returns null for missing, non-finite, or nonpositive market cap', () => {
    expect(calculateEnterpriseValue(null, 200, 50)).toBeNull()
    expect(calculateEnterpriseValue(1_000, undefined, 50)).toBeNull()
    expect(calculateEnterpriseValue(1_000, 200, null)).toBeNull()
    expect(
      calculateEnterpriseValue(Number.NaN, 200, 50),
    ).toBeNull()
    expect(
      calculateEnterpriseValue(1_000, Number.POSITIVE_INFINITY, 50),
    ).toBeNull()
    expect(
      calculateEnterpriseValue(1_000, 200, Number.NaN),
    ).toBeNull()
    expect(calculateEnterpriseValue(0, 200, 50)).toBeNull()
    expect(calculateEnterpriseValue(-1, 200, 50)).toBeNull()
  })
})

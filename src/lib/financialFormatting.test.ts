import { describe, expect, it } from 'vitest'
import {
  formatFinancialAmount,
  formatSharePriceUsd,
  formatSharesInMillions,
} from './financialFormatting'

describe('formatFinancialAmount', () => {
  it('groups thousands and keeps up to two decimal places', () => {
    expect(formatFinancialAmount(1234.5)).toBe('1,234.5')
  })

  it('shows negative amounts in parentheses', () => {
    expect(formatFinancialAmount(-1234.5)).toBe('(1,234.5)')
  })

  it('shows zero without a negative sign or parentheses', () => {
    expect(formatFinancialAmount(0)).toBe('0')
  })
})

describe('market data formatting', () => {
  it('formats a share price as dollars per share', () => {
    expect(formatSharePriceUsd(28.5)).toBe('$28.5')
  })

  it('formats diluted shares as a count in millions', () => {
    expect(formatSharesInMillions(21.5)).toBe('21.5')
  })
})

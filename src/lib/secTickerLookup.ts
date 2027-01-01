export interface SecTickerLookupResult {
  cik: string
  title: string
}

export type SecTickerLookup = (ticker: unknown) => SecTickerLookupResult | null

const TICKER_PATTERN = /^[A-Z0-9]{1,6}(?:[.-][A-Z0-9]{1,3})?$/
const CIK_PATTERN = /^\d{1,10}$/

export function normalizeTicker(input: unknown): string | null {
  if (typeof input !== 'string') return null

  const ticker = input.trim().toUpperCase()

  return ticker.length <= 10 && TICKER_PATTERN.test(ticker) ? ticker : null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizeCik(input: unknown): string | null {
  let digits: string

  if (typeof input === 'number' && Number.isSafeInteger(input) && input > 0) {
    digits = String(input)
  } else if (typeof input === 'string') {
    digits = input.trim()
  } else {
    return null
  }

  if (!CIK_PATTERN.test(digits) || /^0+$/.test(digits)) return null

  return digits.padStart(10, '0')
}

function classShareKey(ticker: string): string {
  return ticker.replace('.', '-')
}

function addUniqueLookup(
  lookup: Map<string, SecTickerLookupResult | null>,
  key: string,
  candidate: SecTickerLookupResult,
): void {
  if (!lookup.has(key)) {
    lookup.set(key, candidate)
    return
  }

  const current = lookup.get(key)
  if (current && current.cik !== candidate.cik) lookup.set(key, null)
}

export function createSecTickerLookup(companyTickers: unknown): SecTickerLookup {
  const exactTickers = new Map<string, SecTickerLookupResult | null>()
  const classShareAliases = new Map<string, SecTickerLookupResult | null>()

  if (isRecord(companyTickers)) {
    for (const rawCompany of Object.values(companyTickers)) {
      if (!isRecord(rawCompany)) continue

      const ticker = normalizeTicker(rawCompany.ticker)
      const cik = normalizeCik(rawCompany.cik_str)
      const title =
        typeof rawCompany.title === 'string' ? rawCompany.title.trim() : ''

      if (!ticker || !cik || !title) continue

      const result = { cik, title }
      addUniqueLookup(exactTickers, ticker, result)
      addUniqueLookup(classShareAliases, classShareKey(ticker), result)
    }
  }

  return (input: unknown): SecTickerLookupResult | null => {
    const ticker = normalizeTicker(input)
    if (!ticker) return null

    if (exactTickers.has(ticker)) return exactTickers.get(ticker) ?? null

    return classShareAliases.get(classShareKey(ticker)) ?? null
  }
}

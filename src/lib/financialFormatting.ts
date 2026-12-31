const numberFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 2,
})

function formatNumber(value: number): string {
  return numberFormatter.format(value)
}

export function formatFinancialAmount(value: number): string {
  const formatted = formatNumber(Math.abs(value))
  return value < 0 ? `(${formatted})` : formatted
}

export function formatSharePriceUsd(value: number): string {
  return `$${formatNumber(value)}`
}

export function formatSharesInMillions(value: number): string {
  return formatNumber(value)
}

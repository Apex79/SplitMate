const formatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
})

export const currency = (paise: number) => formatter.format(paise / 100)
export const toPaise = (amount: string) => {
  if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(amount.trim())) return NaN
  const [rupees, fraction = ''] = amount.trim().split('.')
  return Number(rupees) * 100 + Number(fraction.padEnd(2, '0'))
}

export function equalShares(total: number, ids: string[]): Record<string, number> {
  if (!Number.isSafeInteger(total) || total < 0 || ids.length === 0) return {}
  const ordered = [...new Set(ids)].sort()
  const quotient = Math.floor(total / ordered.length)
  const remainder = total % ordered.length
  return Object.fromEntries(ordered.map((id, index) => [id, quotient + Number(index < remainder)]))
}

export function customSplitValid(total: number, shares: Record<string, number>) {
  const amounts = Object.values(shares)
  return (
    Number.isSafeInteger(total) &&
    total > 0 &&
    amounts.length > 0 &&
    amounts.every((amount) => Number.isSafeInteger(amount) && amount >= 0) &&
    amounts.reduce((sum, amount) => sum + amount, 0) === total
  )
}

export const upiPattern = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9.-]{2,64}$/

export function upiLink(id: string, name: string, amount: number) {
  if (!upiPattern.test(id) || !Number.isSafeInteger(amount) || amount <= 0) return ''
  return `upi://pay?pa=${encodeURIComponent(id)}&pn=${encodeURIComponent(name)}&am=${(amount / 100).toFixed(2)}&cu=INR`
}

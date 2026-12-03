import { describe, expect, it } from 'vitest'
import { currency, customSplitValid, equalShares, toPaise, upiLink } from './money'

describe('expense share calculations', () => {
  it('splits an even amount between all participants', () => {
    expect(equalShares(60000, ['payer', 'maya', 'riya'])).toEqual({
      payer: 20000,
      maya: 20000,
      riya: 20000,
    })
  })

  it('allocates remainder paise by ID independently of selection order', () => {
    const expected = { a: 334, b: 334, c: 333 }
    expect(equalShares(1001, ['c', 'b', 'a'])).toEqual(expected)
    expect(equalShares(1001, ['b', 'a', 'c'])).toEqual(expected)
    expect(Object.values(expected).reduce((sum, amount) => sum + amount, 0)).toBe(1001)
  })

  it('handles including and excluding the payer', () => {
    expect(equalShares(30001, ['alex', 'riya', 'dev']).alex).toBe(10001)
    const withoutPayer = equalShares(30001, ['riya', 'dev'])
    expect(withoutPayer).toEqual({ dev: 15001, riya: 15000 })
    expect(withoutPayer).not.toHaveProperty('alex')
    expect(equalShares(100, [])).toEqual({})
  })

  it('requires a nonempty custom split with exact, nonnegative integer shares', () => {
    expect(customSplitValid(60001, { a: 10000, b: 50001, c: 0 })).toBe(true)
    const examples: Record<string, number>[] = [
      { a: 60000 },
      { a: 60002 },
      { a: -1, b: 60002 },
      { a: 60000.5, b: 0.5 },
      { a: NaN },
      {},
    ]
    for (const invalid of examples) {
      expect(customSplitValid(60001, invalid)).toBe(false)
    }
  })
})

describe('INR and UPI', () => {
  it('parses decimal strings exactly into paise and rejects unsupported precision', () => {
    expect(toPaise('0.29')).toBe(29)
    expect(toPaise('12.5')).toBe(1250)
    expect(toPaise(' 41 ')).toBe(4100)
    expect(toPaise('12.001')).toBeNaN()
    expect(toPaise('1e6')).toBeNaN()
  })

  it('formats INR with Indian digit grouping', () => {
    expect(currency(12345678)).toBe('₹1,23,456.78')
    expect(currency(-12000)).toBe('-₹120')
  })

  it('encodes names and UPI IDs and always supplies two amount decimals', () => {
    expect(upiLink('recipient@upi', 'A & B', 15000)).toBe(
      'upi://pay?pa=recipient%40upi&pn=A%20%26%20B&am=150.00&cu=INR',
    )
    expect(upiLink('recipient@upi', 'A', 4001)).toContain('am=40.01')
    expect(upiLink('bad address', 'A', 100)).toBe('')
    expect(upiLink('a1@upi', 'A', 0)).toBe('')
  })
})

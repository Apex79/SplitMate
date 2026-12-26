import { describe, expect, it } from 'vitest'
import { simplifyDebts } from './debts'

describe('group debt simplification', () => {
  it('reduces a three-way cycle to one transfer', () => {
    expect(simplifyDebts({ anuj: 0, swaroop: -10000, roshan: 10000 })).toEqual([
      { from: 'swaroop', to: 'roshan', amount: 10000 },
    ])
  })
  it('conserves each member’s net balance and uses at most n-1 transfers', () => {
    const net = { a: -311, b: -189, c: 101, d: 399, e: 0 }
    const result = simplifyDebts(net)
    const remaining: Record<string, number> = { ...net }
    for (const t of result) {
      expect(t.from).not.toBe(t.to)
      expect(Number.isSafeInteger(t.amount)).toBe(true)
      remaining[t.from] += t.amount
      remaining[t.to] -= t.amount
    }
    expect(result.length).toBeLessThanOrEqual(3)
    expect(Object.values(remaining)).toEqual([0, 0, 0, 0, 0])
  })
  it('returns no payments when everyone is balanced', () => {
    expect(simplifyDebts({ a: 0, b: 0 })).toEqual([])
  })
  it('uses deterministic ties and rejects unbalanced or fractional inputs', () => {
    expect(simplifyDebts({ b: -1, a: -1, d: 1, c: 1 })).toEqual([
      { from: 'a', to: 'c', amount: 1 },
      { from: 'b', to: 'd', amount: 1 },
    ])
    expect(() => simplifyDebts({ a: 1, b: -2 })).toThrow('reconcile')
    expect(() => simplifyDebts({ a: 1.5, b: -1.5 })).toThrow('reconcile')
  })
})

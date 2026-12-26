import type { Group, Workspace } from './workspace'

export type SuggestedTransfer = { from: string; to: string; amount: number }
export type GroupTransfer = SuggestedTransfer & {
  id: string
  groupId: string
  status: 'reserved' | 'awaiting' | 'confirmed' | 'rejected' | 'cancelled'
  upi?: string
  createdAt: string
  reason?: string
}
export type DebtPlan = {
  version: string
  net: Record<string, number>
  suggestions: SuggestedTransfer[]
  transfers: GroupTransfer[]
}

export function simplifyDebts(net: Record<string, number>): SuggestedTransfer[] {
  const entries = Object.entries(net)
  if (
    entries.some(([, amount]) => !Number.isSafeInteger(amount)) ||
    entries.reduce((sum, [, amount]) => sum + BigInt(amount), 0n) !== 0n
  )
    throw new Error('Group balances do not reconcile.')
  const rank = (a: { id: string; amount: number }, b: { id: string; amount: number }) =>
    b.amount - a.amount || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  const debtors = entries
    .filter(([, n]) => n < 0)
    .map(([id, n]) => ({ id, amount: -n }))
    .sort(rank)
  const creditors = entries
    .filter(([, n]) => n > 0)
    .map(([id, n]) => ({ id, amount: n }))
    .sort(rank)
  const result: SuggestedTransfer[] = []
  let d = 0
  let c = 0
  while (d < debtors.length && c < creditors.length) {
    const amount = Math.min(debtors[d].amount, creditors[c].amount)
    result.push({ from: debtors[d].id, to: creditors[c].id, amount })
    debtors[d].amount -= amount
    creditors[c].amount -= amount
    if (!debtors[d].amount) d++
    if (!creditors[c].amount) c++
  }
  return result
}

export function isActiveTransfer(transfer: GroupTransfer) {
  return transfer.status === 'reserved' || transfer.status === 'awaiting'
}

// The local demo mirrors the SQL ledger. Production always uses the server's plan.
export function demoDebtPlan(state: Workspace, group: Group): DebtPlan {
  const ids = new Set(
    state.expenses.filter((e) => e.groupId === group.id && !e.cancelled).map((e) => e.id),
  )
  const obligations = state.settlements.filter((s) => ids.has(s.expenseId))
  const transfers = (state.groupTransfers ?? []).filter((t) => t.groupId === group.id)
  const net: Record<string, number> = Object.fromEntries(group.members.map((id) => [id, 0]))
  function adjust(from: string, to: string, amount: number) {
    net[from] = (net[from] ?? 0) - amount
    net[to] = (net[to] ?? 0) + amount
  }
  for (const share of obligations) {
    if (share.status !== 'confirmed') adjust(share.from, share.to, share.amount)
  }
  for (const transfer of transfers) {
    if (transfer.status === 'confirmed') adjust(transfer.to, transfer.from, transfer.amount)
  }
  return {
    net,
    version: JSON.stringify([group.members, obligations, transfers]),
    suggestions: transfers.some(isActiveTransfer) ? [] : simplifyDebts(net),
    transfers,
  }
}

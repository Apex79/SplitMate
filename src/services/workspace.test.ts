// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest'
import { balances, type Command } from './workspace'
import { demoService } from './demo-workspace'

beforeEach(() => localStorage.clear())

it('reduces balances only after recipient confirmation', async () => {
  const start = await demoService.read()
  expect(balances(start)).toEqual({ payable: 42000, receivable: 30000 })
  await demoService.mutate({ type: 'updateSettlement', id: 'pay-groceries', status: 'awaiting' })
  expect(balances(await demoService.read())).toEqual(balances(start))
  await expect(
    demoService.mutate({ type: 'updateSettlement', id: 'pay-groceries', status: 'confirmed' }),
  ).rejects.toThrow('cannot be reviewed')
  await demoService.mutate({ type: 'updateSettlement', id: 'pay-riya', status: 'confirmed' })
  expect(balances(await demoService.read())).toEqual({ payable: 42000, receivable: 15000 })
  await expect(
    demoService.mutate({ type: 'updateSettlement', id: 'pay-riya', status: 'confirmed' }),
  ).rejects.toThrow('cannot be reviewed')
})

it('recalculates equal shares and creates requests only for positive amounts owed by others', async () => {
  const command: Command = {
    type: 'saveExpense',
    requestId: 'snacks-request',
    data: {
      groupId: 'hostel',
      name: 'Snacks',
      date: '2026-11-30',
      category: 'Food',
      amount: 301,
      method: 'equal',
      shares: { alex: 0, riya: 301, dev: 0 },
      upi: 'alex@example',
    },
  }
  const { id } = await demoService.mutate(command)
  expect(await demoService.mutate(command)).toEqual({ id })
  const state = await demoService.read()
  expect(state.expenses.filter((expense) => expense.id === id)).toHaveLength(1)
  expect(state.expenses.find((expense) => expense.id === id)?.shares).toEqual({
    alex: 101,
    dev: 100,
    riya: 100,
  })
  expect(
    state.settlements.filter((payment) => payment.expenseId === id).map((payment) => payment.from),
  ).toEqual(['dev', 'riya'])
})

it('keeps demo proof out of persistent browser storage', async () => {
  const proof = 'data:image/png;base64,example'
  await demoService.mutate({
    type: 'updateSettlement',
    id: 'pay-groceries',
    status: 'awaiting',
    proof,
  })
  expect(
    (await demoService.read()).settlements.find((payment) => payment.id === 'pay-groceries')?.proof,
  ).toBe(proof)
  expect(localStorage.getItem('splitmate-demo-v1')).not.toContain(proof)
})

it('keeps rejected requests outstanding and allows a debtor to resubmit', async () => {
  await demoService.mutate({
    type: 'updateSettlement',
    id: 'pay-riya',
    status: 'rejected',
    reason: 'Amount missing',
  })
  const state = await demoService.read()
  expect(state.settlements.find((payment) => payment.id === 'pay-riya')).toMatchObject({
    status: 'rejected',
    reason: 'Amount missing',
  })
  expect(balances(state).receivable).toBe(30000)

  const outgoing = state.settlements.find((payment) => payment.id === 'pay-groceries')!
  outgoing.status = 'rejected'
  outgoing.reason = 'Wrong amount'
  localStorage.setItem('splitmate-demo-v1', JSON.stringify(state))
  await demoService.mutate({ type: 'updateSettlement', id: outgoing.id, status: 'awaiting' })
  const updated = await demoService.read()
  const resubmitted = updated.settlements.find((payment) => payment.id === outgoing.id)
  expect(resubmitted?.status).toBe('awaiting')
  expect(resubmitted?.reason).toBeUndefined()
  expect(balances(updated).payable).toBe(42000)
})

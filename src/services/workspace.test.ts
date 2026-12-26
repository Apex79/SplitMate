// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest'
import { balances, type Command } from './workspace'
import { demoService } from './demo-workspace'

const browserAttachments = vi.hoisted(() => new Map<string, string>())
vi.mock('./demo-attachments', () => ({
  loadDemoAttachments: (ids: string[]) =>
    Promise.resolve(
      new Map(
        ids.flatMap((id) => {
          const value = browserAttachments.get(id)
          return value ? [[id, value] as const] : []
        }),
      ),
    ),
  updateDemoAttachments: (adds: Map<string, string>, deletes: string[] = []) => {
    for (const [id, image] of adds) browserAttachments.set(id, image)
    for (const id of deletes) browserAttachments.delete(id)
    return Promise.resolve()
  },
}))

beforeEach(() => {
  localStorage.clear()
  browserAttachments.clear()
})

const picture =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jV1sAAAAASUVORK5CYII='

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

it('stores the proof separately from workspace metadata and reloads it from attachment storage', async () => {
  const proof = picture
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

it('stores an original bill on the expense, not on its settlements, and removes replaced images', async () => {
  const command: Extract<Command, { type: 'saveExpense' }> = {
    type: 'saveExpense',
    requestId: 'dinner-with-bill',
    data: {
      groupId: 'hostel',
      name: 'Dinner',
      date: '2026-12-04',
      category: 'Food',
      amount: 30000,
      method: 'equal',
      shares: { alex: 15000, riya: 15000 },
      upi: 'alex@example',
      bill: picture,
    },
  }
  const { id } = await demoService.mutate(command)
  const withBill = await demoService.read()
  expect(withBill.expenses.find((expense) => expense.id === id)?.bill).toBe(picture)
  expect(withBill.settlements.find((payment) => payment.expenseId === id)?.proof).toBeUndefined()
  expect(localStorage.getItem('splitmate-demo-v1')).not.toContain(picture)
  expect(browserAttachments.size).toBe(1)
  await demoService.mutate({ ...command, data: { ...command.data, id, bill: undefined } })
  expect(
    (await demoService.read()).expenses.find((expense) => expense.id === id)?.bill,
  ).toBeUndefined()
  expect(browserAttachments.size).toBe(0)
})

it('rejects unsupported attachment data without changing the payment status', async () => {
  await expect(
    demoService.mutate({
      type: 'updateSettlement',
      id: 'pay-groceries',
      status: 'awaiting',
      proof: 'data:image/png;base64,PGh0bWw+',
    }),
  ).rejects.toThrow('Payment proof must be')
  expect(
    (await demoService.read()).settlements.find((payment) => payment.id === 'pay-groceries')
      ?.status,
  ).toBe('pending')
  expect(browserAttachments.size).toBe(0)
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

it('keeps demo group debt reservations separate from original expense payments', async () => {
  const fixture = await demoService.read()
  fixture.groups.find((g) => g.id === 'flat')!.adminId = 'alex'
  localStorage.setItem('splitmate-demo-v1', JSON.stringify(fixture))
  await expect(
    demoService.mutate({ type: 'setDebtMode', groupId: 'hostel', enabled: true }),
  ).rejects.toThrow('Review all submitted')
  await demoService.mutate({ type: 'setDebtMode', groupId: 'flat', enabled: true })
  const started = await demoService.read()
  const plan = started.debtPlans!.flat
  expect(plan.suggestions).toEqual([{ from: 'alex', to: 'maya', amount: 42000 }])
  const request: Command = {
    type: 'reserveGroupTransfer',
    groupId: 'flat',
    requestId: 'fake-group-transfer',
    version: plan.version,
    to: 'maya',
    amount: 12000,
  }
  await demoService.mutate(request)
  await demoService.mutate(request)
  const reserved = await demoService.read()
  expect(reserved.debtPlans!.flat.transfers).toHaveLength(1)
  expect(reserved.debtPlans!.flat.suggestions).toEqual([])
  expect(balances(reserved, 'flat')).toEqual({ payable: 42000, receivable: 0 })
  await expect(
    demoService.mutate({ type: 'updateSettlement', id: 'pay-groceries', status: 'awaiting' }),
  ).rejects.toThrow('simplified settlements')
  await demoService.mutate({
    type: 'updateGroupTransfer',
    groupId: 'flat',
    id: 'fake-group-transfer',
    status: 'awaiting',
  })
  await expect(
    demoService.mutate({
      type: 'updateGroupTransfer',
      groupId: 'flat',
      id: 'fake-group-transfer',
      status: 'confirmed',
    }),
  ).rejects.toThrow('only the receiver')
  expect((await demoService.read()).debtPlans!.flat.transfers[0].status).toBe('awaiting')
})

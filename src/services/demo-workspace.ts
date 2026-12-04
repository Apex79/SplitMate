import { loadDemoAttachments, updateDemoAttachments } from './demo-attachments'
import { isAttachmentImage } from './storage'
import { customSplitValid, equalShares, upiPattern } from '../utils/money'
import {
  canChangeExpense,
  type Activity,
  type Command,
  type Workspace,
  type WorkspaceService,
} from './workspace'

const demoId = 'alex'
const friends = [
  { id: 'riya', name: 'Riya Sharma', upi: 'riya@example' },
  { id: 'dev', name: 'Dev Patel', upi: 'dev@example' },
  { id: 'maya', name: 'Maya Singh', upi: 'maya@example' },
]
const storageKey = 'splitmate-demo-v1'
const demoUpdates = new EventTarget()

function sample(): Workspace {
  const now = new Date().toISOString()
  return {
    profile: {
      id: demoId,
      name: 'Alex Morgan',
      email: 'alex@example.test',
      upi: 'alex@example',
      reminders: true,
      notifications: true,
    },
    people: friends,
    groups: [
      {
        id: 'hostel',
        name: 'Hostel Crew',
        description: 'Meals, movie nights and everyday essentials.',
        icon: 'home',
        members: [demoId, 'riya', 'dev', 'maya'],
        adminId: demoId,
        code: 'HOSTEL',
      },
      {
        id: 'flat',
        name: 'Flat 302',
        description: 'Groceries and utilities for the flat.',
        icon: 'basket',
        members: [demoId, 'maya'],
        adminId: 'maya',
        code: 'FLAT30',
      },
    ],
    expenses: [
      {
        id: 'dinner',
        groupId: 'hostel',
        payerId: demoId,
        name: 'Dinner at Social',
        category: 'Food',
        date: now.slice(0, 10),
        amount: 60000,
        method: 'equal',
        shares: { alex: 15000, riya: 15000, dev: 15000, maya: 15000 },
        upi: 'alex@example',
      },
      {
        id: 'groceries',
        groupId: 'flat',
        payerId: 'maya',
        name: 'Weekend groceries',
        category: 'Groceries',
        date: now.slice(0, 10),
        amount: 84000,
        method: 'equal',
        shares: { alex: 42000, maya: 42000 },
        upi: 'maya@example',
      },
    ],
    settlements: [
      {
        id: 'pay-groceries',
        expenseId: 'groceries',
        from: demoId,
        to: 'maya',
        amount: 42000,
        status: 'pending',
      },
      {
        id: 'pay-riya',
        expenseId: 'dinner',
        from: 'riya',
        to: demoId,
        amount: 15000,
        status: 'awaiting',
        submittedAt: now,
      },
      {
        id: 'pay-dev',
        expenseId: 'dinner',
        from: 'dev',
        to: demoId,
        amount: 15000,
        status: 'pending',
      },
      {
        id: 'pay-maya',
        expenseId: 'dinner',
        from: 'maya',
        to: demoId,
        amount: 15000,
        status: 'confirmed',
        submittedAt: now,
      },
    ],
    activity: [
      {
        id: 'initial-dinner',
        kind: 'Expenses',
        title: 'Dinner at Social',
        detail: 'Expense added in Hostel Crew',
        at: now,
        path: '/expenses/dinner',
      },
    ],
    notifications: [
      {
        id: 'initial-payment',
        kind: 'Payments',
        title: 'Riya submitted a payment',
        detail: 'Dinner at Social',
        at: now,
        path: '/payments/pay-riya',
        read: false,
      },
    ],
  }
}

type StoredWorkspace = Omit<Workspace, 'expenses' | 'settlements'> & {
  expenses: (Omit<Workspace['expenses'][number], 'bill'> & { billRef?: string })[]
  settlements: (Omit<Workspace['settlements'][number], 'proof'> & { proofRef?: string })[]
}

async function readDemo() {
  const raw = localStorage.getItem(storageKey)
  const stored: StoredWorkspace = raw ? JSON.parse(raw) : sample()
  const ids = [
    ...stored.expenses.flatMap(({ billRef }) => (billRef ? [billRef] : [])),
    ...stored.settlements.flatMap(({ proofRef }) => (proofRef ? [proofRef] : [])),
  ]
  const images = await loadDemoAttachments(ids)
  function resolve(ref?: string) {
    const image = ref ? images.get(ref) : undefined
    return image && isAttachmentImage(image) ? image : undefined
  }
  const state: Workspace = {
    ...stored,
    expenses: stored.expenses.map(({ billRef, ...expense }) => ({
      ...expense,
      bill: resolve(billRef),
    })),
    settlements: stored.settlements.map(({ proofRef, ...settlement }) => ({
      ...settlement,
      proof: resolve(proofRef),
    })),
  }
  return { state, stored, images, raw, ids }
}

async function persistDemo(state: Workspace, previous: Awaited<ReturnType<typeof readDemo>>) {
  const additions = new Map<string, string>()
  const kept = new Set<string>()
  const expenseRefs = new Map(previous.stored.expenses.map(({ id, billRef }) => [id, billRef]))
  const settlementRefs = new Map(
    previous.stored.settlements.map(({ id, proofRef }) => [id, proofRef]),
  )
  function reference(image?: string, existing?: string) {
    if (!image) return undefined
    const reuse = Boolean(existing && previous.images.get(existing) === image)
    const id = reuse ? existing! : crypto.randomUUID()
    if (!reuse) additions.set(id, image)
    kept.add(id)
    return id
  }
  const expenses = state.expenses.map(({ bill, ...expense }) => ({
    ...expense,
    billRef: reference(bill, expenseRefs.get(expense.id)),
  }))
  const settlements = state.settlements.map(({ proof, ...settlement }) => ({
    ...settlement,
    proofRef: reference(proof, settlementRefs.get(settlement.id)),
  }))
  await updateDemoAttachments(additions)
  try {
    if (localStorage.getItem(storageKey) !== previous.raw)
      throw new Error('The demo changed in another tab. Refresh and try again.')
    localStorage.setItem(storageKey, JSON.stringify({ ...state, expenses, settlements }))
  } catch (error) {
    await updateDemoAttachments(new Map(), [...additions.keys()]).catch(() => undefined)
    throw error
  }
  demoUpdates.dispatchEvent(new Event('update'))
  await updateDemoAttachments(
    new Map(),
    previous.ids.filter((id) => !kept.has(id)),
  ).catch(() => undefined)
}

function record(
  state: Workspace,
  kind: Activity['kind'],
  title: string,
  detail: string,
  path: string,
) {
  const entry = { id: crypto.randomUUID(), kind, title, detail, at: new Date().toISOString(), path }
  state.activity.unshift(entry)
}

function applyDemo(state: Workspace, command: Command): { id?: string } {
  switch (command.type) {
    case 'saveProfile':
      Object.assign(state.profile, command.data)
      return {}
    case 'readNotification':
      state.notifications.forEach((item) => {
        if (!command.id || command.id === item.id) item.read = true
      })
      return {}
    case 'createGroup': {
      const id = crypto.randomUUID()
      state.groups.push({ ...command.data, id, members: [demoId], adminId: demoId, code: code() })
      record(state, 'Groups', 'Group created', command.data.name, `/groups/${id}`)
      return { id }
    }
    case 'joinGroup': {
      const invite = command.code.trim().toUpperCase()
      let group = state.groups.find((item) => item.code === invite)
      if (!group && invite === 'CAMPUS') {
        group = {
          id: 'campus',
          name: 'Campus Hangouts',
          description: 'A sample group you can join in demo mode.',
          icon: 'spark',
          members: ['riya', 'dev'],
          adminId: 'riya',
          code: invite,
        }
        state.groups.push(group)
      }
      if (!group) throw new Error('This invitation is invalid or has expired.')
      if (group.members.includes(demoId)) throw new Error('You already belong to this group.')
      group.members.push(demoId)
      record(state, 'Groups', 'Group joined', group.name, `/groups/${group.id}`)
      return { id: group.id }
    }
    case 'editGroup':
    case 'leaveGroup':
    case 'rotateCode': {
      const group = state.groups.find(
        (item) => item.id === command.id && item.members.includes(demoId),
      )
      if (!group) throw new Error('Group not found.')
      if (command.type !== 'leaveGroup' && group.adminId !== demoId)
        throw new Error('Only the group admin can do that.')
      if (command.type === 'editGroup' && 'data' in command) {
        Object.assign(group, command.data)
        record(state, 'Groups', 'Group updated', group.name, `/groups/${group.id}`)
      } else if (command.type === 'rotateCode') {
        group.code = code()
        record(state, 'Groups', 'Invitation replaced', group.name, `/groups/${group.id}`)
      } else if (command.type === 'leaveGroup') {
        if (group.adminId === demoId)
          throw new Error('Transfer group administration before leaving.')
        const unsettled = state.settlements.some(
          (payment) =>
            payment.status !== 'confirmed' &&
            (payment.from === demoId || payment.to === demoId) &&
            state.expenses.some(
              (expense) => expense.id === payment.expenseId && expense.groupId === group.id,
            ),
        )
        if (unsettled) throw new Error('Confirm your outstanding settlements before leaving.')
        group.members = group.members.filter((member) => member !== demoId)
        record(state, 'Groups', 'Group left', group.name, '/groups')
      }
      return { id: group.id }
    }
    case 'saveExpense': {
      const data = command.data
      if (data.bill && !isAttachmentImage(data.bill))
        throw new Error('The bill must be a JPEG, PNG or WebP image up to 1 MB.')
      const group = state.groups.find(
        (item) => item.id === data.groupId && item.members.includes(demoId),
      )
      const ids = Object.keys(data.shares)
      if (!group || ids.some((id) => !group.members.includes(id)))
        throw new Error('Select participants who belong to the group.')
      const shares = data.method === 'equal' ? equalShares(data.amount, ids) : data.shares
      if (!customSplitValid(data.amount, shares))
        throw new Error('Shares must add up to the expense total.')
      if (!data.qr && !(data.upi && upiPattern.test(data.upi)))
        throw new Error('Provide valid receiving details.')
      const current = state.expenses.find((item) => item.id === data.id)
      if (current && !canChangeExpense(state, current))
        throw new Error('This expense can no longer be edited.')
      if (data.id && !current) throw new Error('Expense not found.')
      const id = current?.id ?? command.requestId
      if (!current && state.expenses.some((item) => item.id === id)) return { id }
      const expense = { ...data, id, shares, payerId: demoId }
      state.expenses = [expense, ...state.expenses.filter((item) => item.id !== id)]
      state.settlements = state.settlements.filter((item) => item.expenseId !== id)
      for (const [from, amount] of Object.entries(shares)) {
        if (from !== demoId && amount > 0)
          state.settlements.push({
            id: crypto.randomUUID(),
            expenseId: id,
            from,
            to: demoId,
            amount,
            status: 'pending',
          })
      }
      record(
        state,
        'Expenses',
        current ? 'Expense updated' : 'Expense added',
        data.name,
        `/expenses/${id}`,
      )
      return { id }
    }
    case 'cancelExpense': {
      const expense = state.expenses.find((item) => item.id === command.id)
      if (!expense || !canChangeExpense(state, expense))
        throw new Error('This expense can no longer be cancelled.')
      expense.cancelled = true
      expense.bill = undefined
      state.settlements = state.settlements.filter((item) => item.expenseId !== expense.id)
      record(state, 'Expenses', 'Expense cancelled', expense.name, `/expenses/${expense.id}`)
      return {}
    }
    case 'updateSettlement': {
      const payment = state.settlements.find((item) => item.id === command.id)
      if (!payment) throw new Error('Payment request not found.')
      if (command.status === 'awaiting') {
        if (payment.from !== demoId || !['pending', 'rejected'].includes(payment.status))
          throw new Error('This payment cannot be submitted.')
        if (command.proof && !isAttachmentImage(command.proof))
          throw new Error('Payment proof must be a JPEG, PNG or WebP image up to 1 MB.')
        payment.proof = command.proof
        payment.submittedAt = new Date().toISOString()
        payment.reason = undefined
      } else {
        if (payment.to !== demoId || payment.status !== 'awaiting')
          throw new Error('This payment cannot be reviewed.')
        payment.reason = command.status === 'rejected' ? command.reason : undefined
      }
      payment.status = command.status
      const expense = state.expenses.find((item) => item.id === payment.expenseId)!
      const title =
        command.status === 'awaiting'
          ? 'Payment submitted'
          : command.status === 'confirmed'
            ? 'Payment confirmed'
            : 'Payment rejected'
      record(state, 'Payments', title, expense.name, `/payments/${payment.id}`)
      return {}
    }
  }
}

function code() {
  return crypto.randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase()
}

export const demoService: WorkspaceService = {
  async read() {
    return (await readDemo()).state
  },
  async mutate(command) {
    const prior = await readDemo()
    const result = applyDemo(prior.state, command)
    await persistDemo(prior.state, prior)
    return result
  },
  subscribe(onUpdate) {
    const onStorage = (event: StorageEvent) => {
      if (event.key === storageKey) onUpdate()
    }
    demoUpdates.addEventListener('update', onUpdate)
    window.addEventListener('storage', onStorage)
    return () => {
      demoUpdates.removeEventListener('update', onUpdate)
      window.removeEventListener('storage', onStorage)
    }
  },
}

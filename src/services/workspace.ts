import type { DebtPlan, GroupTransfer } from './debts'

export const categories = [
  'Food',
  'Groceries',
  'Travel',
  'Entertainment',
  'Shopping',
  'Rent',
  'Utilities',
  'Education',
  'Other',
] as const
export type Category = (typeof categories)[number]
export type Person = { id: string; name: string; avatar?: string; upi?: string; qr?: string }
export type Profile = Person & { email: string; reminders: boolean; notifications: boolean }
export type Group = {
  id: string
  name: string
  description: string
  image?: string
  icon: string
  members: string[]
  adminId: string
  code: string
  simplifyDebts?: boolean
}
export type Expense = {
  id: string
  groupId: string
  payerId: string
  name: string
  category: Category
  date: string
  amount: number
  method: 'equal' | 'custom'
  shares: Record<string, number>
  upi?: string
  qr?: string
  bill?: string
  cancelled?: boolean
}
export type Status = 'pending' | 'awaiting' | 'confirmed' | 'rejected'
export type Settlement = {
  id: string
  expenseId: string
  from: string
  to: string
  amount: number
  status: Status
  proof?: string
  submittedAt?: string
  reason?: string
}
export type Activity = {
  id: string
  kind: 'Expenses' | 'Payments' | 'Groups'
  title: string
  detail: string
  at: string
  path: string
}
export type Notification = Activity & { read: boolean }
export type Workspace = {
  profile: Profile
  people: Person[]
  groups: Group[]
  expenses: Expense[]
  settlements: Settlement[]
  activity: Activity[]
  notifications: Notification[]
  debtPlans?: Record<string, DebtPlan>
  groupTransfers?: GroupTransfer[]
}
type GroupInput = Pick<Group, 'name' | 'description' | 'image' | 'icon'>
export type ExpenseInput = Omit<Expense, 'id' | 'payerId' | 'cancelled'> & { id?: string }
export type Command =
  | { type: 'createGroup' | 'editGroup'; data: GroupInput; id?: string }
  | { type: 'joinGroup'; code: string }
  | { type: 'leaveGroup' | 'rotateCode' | 'cancelExpense'; id: string }
  | { type: 'saveExpense'; requestId: string; data: ExpenseInput }
  | {
      type: 'updateSettlement'
      id: string
      status: Exclude<Status, 'pending'>
      proof?: string
      reason?: string
    }
  | { type: 'setDebtMode'; groupId: string; enabled: boolean }
  | {
      type: 'reserveGroupTransfer'
      groupId: string
      requestId: string
      version: string
      to: string
      amount: number
    }
  | {
      type: 'updateGroupTransfer'
      groupId: string
      id: string
      status: 'awaiting' | 'confirmed' | 'rejected' | 'cancelled'
      reason?: string
    }
  | { type: 'readNotification'; id?: string }
  | { type: 'saveProfile'; data: Partial<Profile> }

export interface WorkspaceService {
  read(): Promise<Workspace>
  mutate(command: Command): Promise<{ id?: string }>
  subscribe?(onUpdate: () => void): () => void
}

function hasSettlements(state: Workspace, id: string) {
  return state.settlements.some(
    (payment) => payment.expenseId === id && ['awaiting', 'confirmed'].includes(payment.status),
  )
}

export function canChangeExpense(state: Workspace, expense: Expense) {
  const group = state.groups.find((g) => g.id === expense.groupId)
  if (group?.simplifyDebts && Object.keys(expense.shares).some((id) => !group.members.includes(id)))
    return false
  return (
    expense.payerId === state.profile.id && !expense.cancelled && !hasSettlements(state, expense.id)
  )
}

export const statusLabels: Record<Status, string> = {
  pending: 'Pending',
  awaiting: 'Awaiting confirmation',
  confirmed: 'Confirmed',
  rejected: 'Rejected',
}

export function person(state: Workspace, id: string) {
  return id === state.profile.id
    ? state.profile
    : (state.people.find((item) => item.id === id) ?? { id, name: 'Former member' })
}

export function isSimplifiedExpense(state: Workspace, expenseId: string) {
  const expense = state.expenses.find((item) => item.id === expenseId)
  return Boolean(state.groups.find((group) => group.id === expense?.groupId)?.simplifyDebts)
}

export function balances(state: Workspace, groupId?: string) {
  const ids = groupId
    ? new Set(
        state.expenses
          .filter((expense) => expense.groupId === groupId)
          .map((expense) => expense.id),
      )
    : null
  const totals = state.settlements.reduce(
    (totals, payment) => {
      if (
        payment.status !== 'confirmed' &&
        (!ids || ids.has(payment.expenseId)) &&
        !isSimplifiedExpense(state, payment.expenseId)
      ) {
        if (payment.from === state.profile.id) totals.payable += payment.amount
        if (payment.to === state.profile.id) totals.receivable += payment.amount
      }
      return totals
    },
    { payable: 0, receivable: 0 },
  )
  for (const group of state.groups) {
    if (!group.simplifyDebts || (groupId && group.id !== groupId)) continue
    const net = state.debtPlans?.[group.id]?.net[state.profile.id] ?? 0
    if (net < 0) totals.payable -= net
    else totals.receivable += net
  }
  return totals
}

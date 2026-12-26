import {
  ArrowDownLeft,
  ArrowUpRight,
  ShoppingBasket,
  BookOpen,
  Bolt,
  Building2,
  Clapperboard,
  House,
  Plane,
  Receipt,
  ShoppingBag,
  Sparkles,
  Utensils,
  Users,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { Avatar } from './ui'
import { useBase } from '../lib/workspace'
import {
  person,
  statusLabels,
  type Category,
  type Group,
  type Settlement,
  type Status,
  type Workspace,
} from '../services/workspace'
import { currency } from '../utils/money'

export const groupIcons = { home: House, basket: ShoppingBasket, spark: Sparkles, users: Users }
const categoryIcons: Record<Category, typeof Receipt> = {
  Food: Utensils,
  Groceries: ShoppingBasket,
  Travel: Plane,
  Entertainment: Clapperboard,
  Shopping: ShoppingBag,
  Rent: Building2,
  Utilities: Bolt,
  Education: BookOpen,
  Other: Receipt,
}

export function CategoryTile({ category }: { category: Category }) {
  const Icon = categoryIcons[category]
  return (
    <span className="tile">
      <Icon size={19} />
    </span>
  )
}

export function GroupTile({ group }: { group: Group }) {
  const Icon = groupIcons[group.icon as keyof typeof groupIcons] ?? Users
  return (
    <span className="tile group-tile">
      {group.image ? <img src={group.image} alt="" /> : <Icon size={21} />}
    </span>
  )
}

export function StatusPill({ status }: { status: Status }) {
  return <span className={`status-pill status-${status}`}>{statusLabels[status]}</span>
}

export function BalancePair({ payable, receivable }: { payable: number; receivable: number }) {
  return (
    <div className="balance-pair">
      <div>
        <span>
          <ArrowDownLeft size={17} /> To receive
        </span>
        <strong className="positive money">{currency(receivable)}</strong>
      </div>
      <div>
        <span>
          <ArrowUpRight size={17} /> You owe
        </span>
        <strong className="negative money">{currency(payable)}</strong>
      </div>
    </div>
  )
}

export function PaymentRow({ state, payment }: { state: Workspace; payment: Settlement }) {
  const base = useBase()
  const expense = state.expenses.find((item) => item.id === payment.expenseId)
  const group = state.groups.find((item) => item.id === expense?.groupId)
  const outgoing = payment.from === state.profile.id
  const counterpart = person(state, outgoing ? payment.to : payment.from)
  return (
    <Link className="list-row" to={`${base}/payments/${payment.id}`}>
      <Avatar name={counterpart.name} src={counterpart.avatar} />
      <div className="row-main">
        <strong>{counterpart.name}</strong>
        <span>{[expense?.name, group?.name].filter(Boolean).join(' · ')}</span>
      </div>
      <div className="row-right">
        <strong className={`money ${outgoing ? 'negative' : 'positive'}`}>
          {currency(payment.amount)}
        </strong>
        {group?.simplifyDebts && payment.status !== 'confirmed' ? (
          <span>Original share</span>
        ) : (
          <StatusPill status={payment.status} />
        )}
      </div>
    </Link>
  )
}

export function DateText({ value }: { value: string }) {
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value)
  return (
    <time dateTime={value}>
      {new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(date)}
    </time>
  )
}

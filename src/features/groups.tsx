import { useRef, useState, type FormEvent } from 'react'
import { Clipboard, Link2, Plus, Search, Settings, Users } from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { motion } from 'motion/react'
import { toast } from 'sonner'
import { Avatar, Button, Empty, ErrorState, Field, PageHead, Sheet } from '../components/ui'
import {
  BalancePair,
  CategoryTile,
  DateText,
  GroupTile,
  groupIcons,
  PaymentRow,
} from '../components/workspace-ui'
import { useBase, useWorkspaceMutation, WorkspaceData } from '../lib/workspace'
import { readImage } from '../services/storage'
import { balances, person, type Group, type Workspace } from '../services/workspace'
import { currency } from '../utils/money'
import { GroupDebts } from './group-debts'

export function Groups() {
  const [params, setParams] = useSearchParams()
  const base = useBase()
  const modal = params.get('action')
  const [search, setSearch] = useState('')
  return (
    <>
      <PageHead title="Groups" detail="Organize shared expenses by the people you pay with.">
        <Button variant="outline" onClick={() => setParams({ action: 'join' })}>
          <Link2 size={16} /> Join group
        </Button>
        <Button onClick={() => setParams({ action: 'create' })}>
          <Plus size={17} /> Create group
        </Button>
      </PageHead>
      <WorkspaceData>
        {(state) => {
          const groups = state.groups.filter(
            (group) =>
              group.members.includes(state.profile.id) &&
              group.name.toLowerCase().includes(search.trim().toLowerCase()),
          )
          return (
            <>
              <div className="search-field">
                <Search size={19} />
                <input
                  aria-label="Search groups"
                  placeholder="Search groups…"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
              {groups.length ? (
                <div className="group-grid">
                  {groups.map((group) => {
                    const totals = balances(state, group.id)
                    const net = totals.receivable - totals.payable
                    return (
                      <Link
                        key={group.id}
                        to={`${base}/groups/${group.id}`}
                        className="panel group-card"
                      >
                        <GroupTile group={group} />
                        <h2>{group.name}</h2>
                        <p className="muted">{group.description || 'Shared expenses'}</p>
                        <div>
                          <span>
                            <Users size={16} /> {group.members.length}{' '}
                            {group.members.length === 1 ? 'member' : 'members'}
                          </span>
                          <strong
                            className={
                              net < 0
                                ? 'negative money'
                                : net > 0
                                  ? 'positive money'
                                  : 'muted money'
                            }
                          >
                            {net > 0 && '+'}
                            {currency(net)}
                          </strong>
                        </div>
                      </Link>
                    )
                  })}
                </div>
              ) : (
                <Empty
                  title={search ? 'No matching groups' : 'No groups yet'}
                  detail={
                    search ? 'Try a different group name.' : 'Create or join your first group.'
                  }
                />
              )}
              <Sheet
                title="Create a group"
                description="Give your shared expenses a place to live."
                open={modal === 'create'}
                onOpenChange={(open) => {
                  if (!open) setParams({})
                }}
              >
                <GroupForm />
              </Sheet>
              <Sheet
                title="Join a group"
                description="Enter the invitation code shared by a group member."
                open={modal === 'join'}
                onOpenChange={(open) => {
                  if (!open) setParams({})
                }}
              >
                <JoinForm initial={params.get('code') ?? ''} />
              </Sheet>
            </>
          )
        }}
      </WorkspaceData>
    </>
  )
}

function GroupForm({ group }: { group?: Group }) {
  const base = useBase()
  const navigate = useNavigate()
  const mutation = useWorkspaceMutation()
  const [image, setImage] = useState(group?.image)
  const [uploading, setUploading] = useState(false)
  const [icon, setIcon] = useState(group?.icon ?? 'home')
  const [error, setError] = useState('')
  const lock = useRef(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (lock.current || uploading) return
    const values = new FormData(event.currentTarget)
    const name = String(values.get('name')).trim()
    if (name.length < 2) {
      setError('Enter a group name with at least 2 characters.')
      return
    }
    lock.current = true
    try {
      const result = await mutation.mutateAsync({
        type: group ? 'editGroup' : 'createGroup',
        id: group?.id,
        data: { name, description: String(values.get('description')).trim(), image, icon },
      })
      toast.success(group ? 'Group updated' : 'Group created')
      navigate(`${base}/groups/${result.id}${group ? '' : '?invite=1'}`)
    } catch {
      lock.current = false
    }
  }

  return (
    <form className="form-stack" onSubmit={submit}>
      <Field label="Group name" error={error}>
        <input
          name="name"
          defaultValue={group?.name}
          maxLength={60}
          required
          placeholder="e.g. Hostel Crew"
        />
      </Field>
      <Field label="Description (optional)">
        <textarea name="description" defaultValue={group?.description} maxLength={200} rows={3} />
      </Field>
      <fieldset>
        <legend>Group icon</legend>
        <div className="segmented">
          {Object.entries(groupIcons).map(([name, Icon]) => (
            <button
              key={name}
              type="button"
              aria-label={`${name} icon`}
              aria-pressed={icon === name}
              onClick={() => setIcon(name)}
            >
              <Icon size={19} />
            </button>
          ))}
        </div>
      </fieldset>
      <Field label="Group image (optional)">
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={async (event) => {
            const file = event.target.files?.[0]
            if (!file) return
            setUploading(true)
            try {
              setImage(await readImage(file))
            } catch (error) {
              toast.error((error as Error).message)
            } finally {
              setUploading(false)
            }
          }}
        />
      </Field>
      {image && (
        <div className="image-edit">
          <img src={image} alt="Group image preview" />
          <Button type="button" variant="ghost" onClick={() => setImage(undefined)}>
            Remove image
          </Button>
        </div>
      )}
      <Button disabled={mutation.isPending || uploading}>
        {mutation.isPending ? 'Saving…' : group ? 'Save changes' : 'Create group'}
      </Button>
    </form>
  )
}

function JoinForm({ initial }: { initial: string }) {
  const [code, setCode] = useState(initial)
  const mutation = useWorkspaceMutation()
  const base = useBase()
  const navigate = useNavigate()
  return (
    <form
      className="form-stack"
      onSubmit={(event) => {
        event.preventDefault()
        if (!code.trim() || mutation.isPending) return
        mutation.mutate(
          { type: 'joinGroup', code },
          {
            onSuccess: ({ id }) => {
              toast.success('You joined the group')
              navigate(`${base}/groups/${id}`)
            },
          },
        )
      }}
    >
      <Field label="Invitation code">
        <input
          value={code}
          onChange={(event) => setCode(event.target.value.toUpperCase())}
          required
          maxLength={32}
          autoCapitalize="characters"
          placeholder="Enter code"
        />
      </Field>
      {base === '/demo' && (
        <p className="muted">
          Try <strong>CAMPUS</strong> to join a sample group.
        </p>
      )}
      {mutation.error && <ErrorState message={mutation.error.message} />}
      <Button disabled={mutation.isPending || !code.trim()}>
        {mutation.isPending ? 'Joining…' : 'Join group'}
      </Button>
    </form>
  )
}

export function Invitation() {
  const { code } = useParams()
  return (
    <>
      <PageHead title="Group invitation" detail="Review the code before joining." />
      <WorkspaceData>
        {() => (
          <div className="panel form-panel">
            <JoinForm initial={code ?? ''} />
          </div>
        )}
      </WorkspaceData>
    </>
  )
}

export function GroupDetail({ settings = false }: { settings?: boolean }) {
  const { groupId } = useParams()
  return (
    <WorkspaceData>
      {(state) => {
        const group = state.groups.find(
          (item) => item.id === groupId && item.members.includes(state.profile.id),
        )
        if (!group)
          return (
            <Empty
              title="Group unavailable"
              detail="Check that the invitation is valid and that you’re a member."
            />
          )
        return settings ? (
          <GroupSettings state={state} group={group} />
        ) : (
          <GroupOverview group={group} state={state} />
        )
      }}
    </WorkspaceData>
  )
}

const tabs = ['Expenses', 'Balances', 'Members'] as const

function GroupOverview({ state, group }: { state: Workspace; group: Group }) {
  const base = useBase()
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<(typeof tabs)[number]>(() =>
    params.get('view') === 'balances' ? 'Balances' : 'Expenses',
  )
  const showInvite = params.get('invite') === '1'
  const expenses = state.expenses.filter((expense) => expense.groupId === group.id)
  const expenseIds = new Set(expenses.map((expense) => expense.id))
  const payments = state.settlements.filter(
    (payment) =>
      expenseIds.has(payment.expenseId) && [payment.from, payment.to].includes(state.profile.id),
  )
  return (
    <>
      <PageHead title={group.name} detail={group.description}>
        <Button asChild variant="outline">
          <Link to={`${base}/groups/${group.id}/settings`}>
            <Settings size={16} /> Settings
          </Link>
        </Button>
        <Button variant="outline" onClick={() => setParams({ invite: '1' })}>
          <Link2 size={16} /> Invite
        </Button>
        <Button asChild>
          <Link to={`${base}/expenses/new?group=${group.id}`}>
            <Plus size={17} /> Add expense
          </Link>
        </Button>
      </PageHead>
      <div className="panel group-overview">
        <div className="avatar-row">
          <GroupTile group={group} />
          <div>
            <strong>
              {group.members.length} {group.members.length === 1 ? 'member' : 'members'}
            </strong>
            <div className="avatar-stack">
              {group.members.slice(0, 5).map((id) => (
                <Avatar key={id} name={person(state, id).name} src={person(state, id).avatar} />
              ))}
            </div>
          </div>
        </div>
        <BalancePair {...balances(state, group.id)} />
      </div>
      <div className="tabs" aria-label="Group views">
        {tabs.map((item) => (
          <button key={item} aria-pressed={tab === item} onClick={() => setTab(item)}>
            {item}
            {tab === item && <motion.span layoutId="group-tab" className="tab-indicator" />}
          </button>
        ))}
      </div>
      {tab === 'Expenses' &&
        (expenses.length ? (
          <div className="panel list-panel">
            {[...expenses]
              .sort((a, b) => b.date.localeCompare(a.date))
              .map((expense) => {
                const current = state.settlements.filter(
                  (payment) => payment.expenseId === expense.id,
                )
                const settled = current.every((payment) => payment.status === 'confirmed')
                return (
                  <Link key={expense.id} className="list-row" to={`${base}/expenses/${expense.id}`}>
                    <CategoryTile category={expense.category} />
                    <div className="row-main">
                      <strong>{expense.name}</strong>
                      <span>
                        {person(state, expense.payerId).name} · <DateText value={expense.date} />
                      </span>
                    </div>
                    <div className="row-right">
                      <strong className="money">{currency(expense.amount)}</strong>
                      <span>
                        {expense.cancelled
                          ? 'Cancelled'
                          : `Your share ${currency(expense.shares[state.profile.id] ?? 0)} · ${group.simplifyDebts ? 'Original split' : settled ? 'Settled' : 'Outstanding'}`}
                      </span>
                    </div>
                  </Link>
                )
              })}
          </div>
        ) : (
          <Empty
            title="No expenses yet"
            detail="Add your first shared expense."
            to={`${base}/expenses/new?group=${group.id}`}
            action="Add expense"
          />
        ))}
      {tab === 'Balances' && (
        <div className="form-stack">
          <GroupDebts state={state} group={group} />
          {group.simplifyDebts && payments.length > 0 && (
            <h2>Original expense payment records (history)</h2>
          )}
          {payments.length ? (
            <div className="panel list-panel">
              {payments.map((payment) => (
                <PaymentRow key={payment.id} state={state} payment={payment} />
              ))}
            </div>
          ) : (
            <Empty title="No group payments" />
          )}
        </div>
      )}
      {tab === 'Members' && (
        <div className="panel list-panel">
          {group.members.map((id) => {
            const member = person(state, id)
            return (
              <div className="list-row" key={id}>
                <Avatar name={member.name} src={member.avatar} />
                <div className="row-main">
                  <strong>
                    {member.name}
                    {id === state.profile.id ? ' (you)' : ''}
                  </strong>
                  <span>{id === group.adminId ? 'Admin' : 'Member'}</span>
                </div>
              </div>
            )
          })}
        </div>
      )}
      <Sheet
        title="Invite to group"
        description="Share this code or invitation link with your group."
        open={showInvite}
        onOpenChange={(open) => {
          if (!open) setParams({})
        }}
      >
        <InviteShare group={group} />
      </Sheet>
    </>
  )
}

function InviteShare({ group }: { group: Group }) {
  const base = useBase()
  const url = `${window.location.origin}${base === '/demo' ? '/demo' : ''}/invite/${encodeURIComponent(group.code)}`
  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value)
      toast.success(`${label} copied`)
    } catch {
      toast.error('Copy the invitation manually.')
    }
  }
  return (
    <div className="form-stack">
      <div className="invite-code">{group.code}</div>
      <Field label="Invitation link">
        <input value={url} readOnly onFocus={(event) => event.currentTarget.select()} />
      </Field>
      <div className="action-row">
        <Button variant="outline" onClick={() => void copy(group.code, 'Code')}>
          <Clipboard size={16} /> Copy code
        </Button>
        <Button onClick={() => void copy(url, 'Link')}>
          <Link2 size={16} /> Copy link
        </Button>
      </div>
    </div>
  )
}

function GroupSettings({ state, group }: { state: Workspace; group: Group }) {
  const admin = state.profile.id === group.adminId
  const base = useBase()
  const navigate = useNavigate()
  const mutation = useWorkspaceMutation()
  const [decision, setDecision] = useState<'leaveGroup' | 'rotateCode' | null>(null)
  const leave = decision === 'leaveGroup'
  return (
    <>
      <PageHead title="Group settings" detail={group.name} />
      <div className="settings-stack">
        {admin && (
          <section className="panel form-panel">
            <h2>Group information</h2>
            <GroupForm group={group} />
          </section>
        )}
        <section className="panel form-panel">
          <h2>Invitations</h2>
          <InviteShare group={group} />
          {admin && (
            <Button variant="outline" onClick={() => setDecision('rotateCode')}>
              Replace invitation code
            </Button>
          )}
        </section>
        <section className="panel form-panel">
          <h2>Membership</h2>
          <p className="muted">
            {admin
              ? 'You are the group admin. You must transfer administration before leaving. Transfers require the approved backend workflow.'
              : 'Any outstanding settlements must be confirmed before you leave.'}
          </p>
          <Button variant="danger" disabled={admin} onClick={() => setDecision('leaveGroup')}>
            Leave group
          </Button>
        </section>
      </div>
      <Sheet
        open={Boolean(decision)}
        onOpenChange={(open) => {
          if (!open && !mutation.isPending) setDecision(null)
        }}
        title={leave ? 'Leave this group?' : 'Replace invitation code?'}
        description={
          leave
            ? 'You’ll lose access to the group until you join again.'
            : 'Existing invitation links and codes will stop working.'
        }
      >
        <div className="action-row">
          <Button variant="outline" onClick={() => setDecision(null)} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button
            disabled={mutation.isPending}
            variant={leave ? 'danger' : 'primary'}
            onClick={() => {
              if (!decision || mutation.isPending) return
              mutation.mutate(
                { type: decision, id: group.id },
                {
                  onSuccess: () => {
                    setDecision(null)
                    if (leave) navigate(`${base}/groups`)
                    toast.success(leave ? 'Group left' : 'Invitation replaced')
                  },
                },
              )
            }}
          >
            {leave ? 'Leave group' : 'Replace code'}
          </Button>
        </div>
      </Sheet>
    </>
  )
}

import { useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowRight, Pencil, Receipt, Users } from 'lucide-react'
import { useForm, useWatch } from 'react-hook-form'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { z } from 'zod'
import { Avatar, Button, Empty, ErrorState, Field, PageHead, Sheet } from '../components/ui'
import { AttachmentInput, AttachmentView } from '../components/attachment'
import { CategoryTile, DateText, StatusPill } from '../components/workspace-ui'
import { useBase, useWorkspaceMutation, WorkspaceData } from '../lib/workspace'
import { readImage } from '../services/storage'
import {
  canChangeExpense,
  categories,
  person,
  type Expense,
  type ExpenseInput,
  type Workspace,
} from '../services/workspace'
import { currency, customSplitValid, equalShares, toPaise, upiPattern } from '../utils/money'

const schema = z.object({
  group: z.string().min(1, 'Choose a group.'),
  amount: z
    .string()
    .refine(
      (amount) => toPaise(amount) > 0,
      'Enter an amount greater than ₹0 with up to two decimals.',
    ),
  name: z.string().trim().min(2, 'Enter an expense description.').max(100),
  category: z.enum(categories),
  date: z.iso.date('Choose a valid date.'),
  method: z.enum(['equal', 'custom']),
  receiving: z.enum(['default', 'alternate', 'qr']),
  upi: z.string().trim(),
})
type Fields = z.infer<typeof schema>

function localDate() {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

function asInput(paise: number) {
  return (paise / 100).toFixed(2)
}

export function ExpenseEditor({ edit = false }: { edit?: boolean }) {
  const [params] = useSearchParams()
  const { expenseId } = useParams()
  const base = useBase()
  return (
    <>
      <PageHead
        title={edit ? 'Edit expense' : 'Add expense'}
        detail="Enter what you paid and choose how to split it."
      />
      <WorkspaceData>
        {(state) => {
          const groups = state.groups.filter((group) => group.members.includes(state.profile.id))
          const expense = state.expenses.find((item) => item.id === expenseId)
          if (
            edit &&
            (!expense ||
              !groups.some((group) => group.id === expense.groupId) ||
              !canChangeExpense(state, expense))
          )
            return <Empty title="This expense can no longer be edited" />
          if (!groups.length)
            return (
              <Empty
                title="Create or join a group first"
                detail="Expenses need a group and at least one participant."
                to={`${base}/groups`}
                action="View groups"
              />
            )
          return (
            <ExpenseForm
              key={edit ? expense?.id : (params.get('group') ?? 'new')}
              state={state}
              expense={edit ? expense : undefined}
              initialGroup={
                groups.some((group) => group.id === params.get('group'))
                  ? params.get('group')!
                  : groups[0].id
              }
            />
          )
        }}
      </WorkspaceData>
    </>
  )
}

function ExpenseForm({
  state,
  expense,
  initialGroup,
}: {
  state: Workspace
  expense?: Expense
  initialGroup: string
}) {
  const base = useBase()
  const navigate = useNavigate()
  const mutation = useWorkspaceMutation()
  const groups = state.groups.filter((group) => group.members.includes(state.profile.id))
  const [selected, setSelected] = useState(() =>
    expense
      ? Object.keys(expense.shares)
      : (groups.find((group) => group.id === initialGroup)?.members ?? []),
  )
  const [custom, setCustom] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      Object.entries(expense?.shares ?? {}).map(([id, share]) => [id, asInput(share)]),
    ),
  )
  const [bill, setBill] = useState(expense?.bill)
  const [readingBill, setReadingBill] = useState(false)
  const [qr, setQr] = useState(expense?.qr)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [review, setReview] = useState<ExpenseInput | null>(null)
  const committing = useRef(false)
  const requestId = useRef('')
  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<Fields>({
    resolver: zodResolver(schema),
    defaultValues: {
      group: expense?.groupId ?? initialGroup,
      name: expense?.name ?? '',
      amount: expense ? asInput(expense.amount) : '',
      category: expense?.category ?? 'Food',
      date: expense?.date ?? localDate(),
      method: expense?.method ?? 'equal',
      receiving: expense?.qr
        ? 'qr'
        : (expense?.upi && expense.upi !== state.profile.upi) || !state.profile.upi
          ? 'alternate'
          : 'default',
      upi: expense?.upi ?? '',
    },
  })
  const [groupId, amount, method, receiving] = useWatch({
    control,
    name: ['group', 'amount', 'method', 'receiving'],
  })
  const members = groups.find((group) => group.id === groupId)?.members ?? []
  const total = toPaise(amount)
  const previewTotal = Number.isNaN(total) ? 0 : total
  const shares =
    method === 'equal'
      ? equalShares(previewTotal, selected)
      : Object.fromEntries(selected.map((id) => [id, toPaise(custom[id] || '0')]))
  const allocated = Object.values(shares).reduce(
    (sum, value) => sum + (Number.isNaN(value) ? 0 : value),
    0,
  )
  const summary = <ExpenseSummary total={previewTotal} shares={shares} state={state} />

  function showReview(values: Fields) {
    if (uploading || readingBill || committing.current) return
    const upi =
      values.receiving === 'default'
        ? state.profile.upi
        : values.receiving === 'alternate'
          ? values.upi
          : undefined
    const receivingQr = values.receiving === 'qr' ? qr || state.profile.qr : undefined
    if (!selected.length) {
      setError('Select at least one participant.')
      return
    }
    if (!customSplitValid(total, shares)) {
      setError('The selected shares must add up exactly to the expense total.')
      return
    }
    if (!receivingQr && (!upi || !upiPattern.test(upi))) {
      setError(
        values.receiving === 'qr'
          ? 'Choose a receiving QR image.'
          : 'Provide a valid receiving UPI ID.',
      )
      return
    }
    setError('')
    requestId.current = crypto.randomUUID()
    setReview({
      id: expense?.id,
      groupId: values.group,
      name: values.name,
      amount: total,
      category: values.category,
      date: values.date,
      method: values.method,
      shares,
      upi,
      qr: receivingQr,
      bill,
    })
  }

  async function confirm() {
    if (committing.current || !review) return
    committing.current = true
    try {
      const result = await mutation.mutateAsync({
        type: 'saveExpense',
        requestId: requestId.current,
        data: review,
      })
      setReview(null)
      toast.success(expense ? 'Expense updated' : 'Expense added')
      navigate(`${base}/expenses/${result.id}`)
    } catch (issue) {
      setError((issue as Error).message)
      committing.current = false
    }
  }

  return (
    <>
      <form className="expense-grid" noValidate onSubmit={handleSubmit(showReview)}>
        <div className="form-stack">
          <section className="panel form-panel">
            <h2>
              <Receipt size={19} /> Expense details
            </h2>
            <Field label="Group" error={errors.group?.message}>
              <select
                {...register('group', {
                  onChange: (event) => {
                    setSelected(
                      groups.find((group) => group.id === event.target.value)?.members ?? [],
                    )
                    setCustom({})
                  },
                })}
              >
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Total amount (₹)" error={errors.amount?.message}>
              <input {...register('amount')} inputMode="decimal" placeholder="0.00" />
            </Field>
            <Field label="Description" error={errors.name?.message}>
              <input {...register('name')} placeholder="e.g. Dinner at Social" maxLength={100} />
            </Field>
            <div className="field-grid">
              <Field label="Category">
                <select {...register('category')}>
                  {categories.map((category) => (
                    <option key={category}>{category}</option>
                  ))}
                </select>
              </Field>
              <Field label="Expense date" error={errors.date?.message}>
                <input type="date" {...register('date')} />
              </Field>
            </div>
          </section>
          <section className="panel form-panel">
            <AttachmentInput
              kind="bill"
              liveBill={base === '/app'}
              value={bill}
              onChange={setBill}
              onBusy={setReadingBill}
              disabled={mutation.isPending}
            />
          </section>
          <section className="panel form-panel">
            <h2>
              <Users size={19} /> Participants and split
            </h2>
            <fieldset>
              <legend>Split method</legend>
              <div className="segmented">
                {(['equal', 'custom'] as const).map((value) => (
                  <button
                    type="button"
                    key={value}
                    aria-pressed={method === value}
                    onClick={() => {
                      if (value === 'custom' && Object.keys(custom).length === 0)
                        setCustom(
                          Object.fromEntries(
                            Object.entries(equalShares(previewTotal, selected)).map(
                              ([id, share]) => [id, asInput(share)],
                            ),
                          ),
                        )
                      setValue('method', value)
                    }}
                  >
                    {value === 'equal' ? 'Equal' : 'Custom'}
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="section-row">
              <span className="muted">
                {selected.length} of {members.length} selected
              </span>
              <button
                className="text-button"
                type="button"
                onClick={() => setSelected(selected.length === members.length ? [] : members)}
              >
                {selected.length === members.length ? 'Deselect all' : 'Select all'}
              </button>
            </div>
            <div className="participants">
              {members.map((id) => {
                const member = person(state, id)
                const isSelected = selected.includes(id)
                const label = member.name + (id === state.profile.id ? ' (you)' : '')
                return (
                  <div className="participant" key={id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() =>
                          setSelected(
                            isSelected ? selected.filter((item) => item !== id) : [...selected, id],
                          )
                        }
                      />
                      <Avatar name={member.name} src={member.avatar} />
                      <span>{label}</span>
                    </label>
                    {isSelected &&
                      (method === 'custom' ? (
                        <input
                          aria-label={`Share for ${member.name}`}
                          className="custom-share"
                          inputMode="decimal"
                          value={custom[id] ?? ''}
                          onChange={(event) => setCustom({ ...custom, [id]: event.target.value })}
                          placeholder="0.00"
                        />
                      ) : (
                        <strong className="money">{currency(shares[id])}</strong>
                      ))}
                  </div>
                )
              })}
            </div>
            {method === 'custom' && (
              <div className="allocation">
                <span>
                  Allocated <strong>{currency(allocated)}</strong>
                </span>
                <span className={allocated > previewTotal ? 'negative' : ''}>
                  {allocated > previewTotal ? 'Overallocated' : 'Remaining'}{' '}
                  <strong>{currency(Math.abs(previewTotal - allocated))}</strong>
                </span>
              </div>
            )}
          </section>
          <section className="panel form-panel">
            <h2>Receiving payment method</h2>
            <Field label="Receiving method">
              <select {...register('receiving')}>
                <option value="default" disabled={!state.profile.upi}>
                  Default UPI ID{state.profile.upi && ` · ${state.profile.upi}`}
                </option>
                <option value="alternate">Alternative UPI ID</option>
                {base === '/demo' && <option value="qr">Custom receiving QR</option>}
              </select>
            </Field>
            {receiving === 'alternate' && (
              <Field label="UPI ID for this expense">
                <input {...register('upi')} placeholder="name@bank" />
              </Field>
            )}
            {receiving === 'qr' && (
              <>
                <p className="muted">
                  A custom QR is shown as uploaded. Participants enter the amount in their payment
                  app.
                </p>
                <Field label="Custom QR image">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={async (event) => {
                      const file = event.target.files?.[0]
                      if (!file) return
                      setUploading(true)
                      try {
                        setQr(await readImage(file))
                      } catch (issue) {
                        setError((issue as Error).message)
                      } finally {
                        setUploading(false)
                      }
                    }}
                  />
                </Field>
                {(qr || state.profile.qr) && (
                  <div className="image-edit">
                    <img src={qr || state.profile.qr} alt="Custom receiving QR preview" />
                    {qr && (
                      <Button type="button" variant="outline" onClick={() => setQr(undefined)}>
                        Remove uploaded QR
                      </Button>
                    )}
                  </div>
                )}
              </>
            )}
          </section>
        </div>
        <aside className="panel form-panel expense-aside">
          <h2>Expense summary</h2>
          {summary}
          <p className="muted">
            These shares are a preview. The approved backend must validate the split when connected.
          </p>
          {error && <ErrorState message={error} />}
          <Button type="submit" disabled={uploading || readingBill || mutation.isPending}>
            Review expense <ArrowRight size={16} />
          </Button>
        </aside>
      </form>
      <Sheet
        open={Boolean(review)}
        onOpenChange={(open) => {
          if (!open && !committing.current) setReview(null)
        }}
        title="Confirm expense"
        description={review?.name ?? 'Review the amount and contributions.'}
      >
        {review && <ExpenseSummary total={review.amount} shares={review.shares} state={state} />}
        <AttachmentView kind="bill" value={review?.bill} liveBill={base === '/app'} />
        {error && <ErrorState message={error} />}
        <div className="action-row">
          <Button variant="outline" disabled={mutation.isPending} onClick={() => setReview(null)}>
            Edit
          </Button>
          <Button disabled={mutation.isPending} onClick={() => void confirm()}>
            {mutation.isPending ? 'Saving…' : 'Confirm expense'}
          </Button>
        </div>
      </Sheet>
    </>
  )
}

function ExpenseSummary({
  total,
  shares,
  state,
}: {
  total: number
  shares: Record<string, number>
  state: Workspace
}) {
  const ownShare = shares[state.profile.id] ?? 0
  const receivable = Object.entries(shares).filter(
    ([id, share]) => id !== state.profile.id && share > 0,
  )
  return (
    <dl className="summary">
      <div>
        <dt>Total expense</dt>
        <dd>{currency(total)}</dd>
      </div>
      <div>
        <dt>Your contribution</dt>
        <dd>{currency(ownShare || 0)}</dd>
      </div>
      <div>
        <dt>Amount receivable</dt>
        <dd className="positive">
          {currency(receivable.reduce((sum, [, share]) => sum + share, 0))}
        </dd>
      </div>
      <div>
        <dt>Members who owe</dt>
        <dd>{receivable.length}</dd>
      </div>
      {Object.entries(shares).map(([id, amount]) => (
        <div className="summary-share" key={id}>
          <dt>
            {person(state, id).name}
            {id === state.profile.id ? ' (you)' : ''}
          </dt>
          <dd>{Number.isNaN(amount) ? '—' : currency(amount)}</dd>
        </div>
      ))}
    </dl>
  )
}

export function ExpenseDetail() {
  const { expenseId } = useParams()
  return (
    <WorkspaceData>
      {(state) => {
        const expense = state.expenses.find((item) => item.id === expenseId)
        const group = state.groups.find(
          (item) => item.id === expense?.groupId && item.members.includes(state.profile.id),
        )
        return expense && group ? (
          <ExpenseView state={state} expense={expense} groupName={group.name} />
        ) : (
          <Empty title="Expense unavailable" />
        )
      }}
    </WorkspaceData>
  )
}

function ExpenseView({
  state,
  expense,
  groupName,
}: {
  state: Workspace
  expense: Expense
  groupName: string
}) {
  const base = useBase()
  const mutation = useWorkspaceMutation()
  const [cancel, setCancel] = useState(false)
  const simplified = state.groups.some(
    (group) => group.id === expense.groupId && group.simplifyDebts,
  )
  const payments = state.settlements.filter((item) => item.expenseId === expense.id)
  const collected = payments
    .filter((item) => item.status === 'confirmed')
    .reduce((sum, payment) => sum + payment.amount, 0)
  const outstanding = payments
    .filter((item) => item.status !== 'confirmed')
    .reduce((sum, payment) => sum + payment.amount, 0)
  const editable = canChangeExpense(state, expense)
  const payer = person(state, expense.payerId)
  const progress =
    collected + outstanding ? Math.round((collected / (collected + outstanding)) * 100) : 0
  return (
    <>
      <PageHead title={expense.name} detail={groupName}>
        {editable && (
          <>
            <Button asChild variant="outline">
              <Link to={`${base}/expenses/${expense.id}/edit`}>
                <Pencil size={16} /> Edit
              </Link>
            </Button>
            <Button variant="danger" onClick={() => setCancel(true)}>
              Cancel expense
            </Button>
          </>
        )}
      </PageHead>
      <div className="expense-grid">
        <section className="panel form-panel">
          <div className="avatar-row">
            <CategoryTile category={expense.category} />
            <div>
              <h2>{currency(expense.amount)}</h2>
              <p className="muted">
                {expense.category} · {expense.method === 'equal' ? 'Equal split' : 'Custom split'} ·{' '}
                <DateText value={expense.date} />
              </p>
            </div>
          </div>
          <p>
            Paid by <strong>{payer.name}</strong>
          </p>
          <AttachmentView kind="bill" value={expense.bill} liveBill={base === '/app'} />
          {expense.cancelled ? (
            <p className="negative">Expense cancelled</p>
          ) : simplified ? (
            <div className="notice">
              Original split only. Payments and remaining balances are managed at group level.{' '}
              <Link className="underline" to={`${base}/groups/${expense.groupId}?view=balances`}>
                View group balances
              </Link>
              .
            </div>
          ) : (
            <>
              <label className="progress-label" htmlFor="collection-progress">
                Collection progress <strong>{progress}%</strong>
              </label>
              <progress id="collection-progress" value={progress} max={100} />
              <dl className="summary">
                <div>
                  <dt>Collected</dt>
                  <dd className="positive">{currency(collected)}</dd>
                </div>
                <div>
                  <dt>Outstanding</dt>
                  <dd>{currency(outstanding)}</dd>
                </div>
              </dl>
            </>
          )}
        </section>
        <section className="panel list-panel">
          <h2 className="list-title">Participants</h2>
          {Object.entries(expense.shares).map(([id, share]) => {
            const member = person(state, id)
            const payment = payments.find((item) => item.from === id)
            const canOpen =
              payment && (payment.from === state.profile.id || payment.to === state.profile.id)
            const content = (
              <>
                <Avatar name={member.name} src={member.avatar} />
                <div className="row-main">
                  <strong>
                    {member.name}
                    {id === state.profile.id ? ' (you)' : ''}
                  </strong>
                  <span>{id === expense.payerId ? 'Payer' : 'Participant'}</span>
                </div>
                <div className="row-right">
                  <strong className="money">{currency(share)}</strong>
                  {payment && (!simplified || payment.status === 'confirmed') && (
                    <StatusPill status={payment.status} />
                  )}
                </div>
              </>
            )
            return canOpen ? (
              <Link className="list-row" key={id} to={`${base}/payments/${payment.id}`}>
                {content}
              </Link>
            ) : (
              <div className="list-row" key={id}>
                {content}
              </div>
            )
          })}
        </section>
      </div>
      <Sheet
        title="Cancel this expense?"
        description="Cancellation removes outstanding payment requests for this expense."
        open={cancel}
        onOpenChange={(open) => {
          if (!mutation.isPending) setCancel(open)
        }}
      >
        <div className="action-row">
          <Button variant="outline" disabled={mutation.isPending} onClick={() => setCancel(false)}>
            Keep expense
          </Button>
          <Button
            variant="danger"
            disabled={mutation.isPending}
            onClick={() => {
              if (mutation.isPending) return
              mutation.mutate(
                { type: 'cancelExpense', id: expense.id },
                {
                  onSuccess: () => {
                    setCancel(false)
                    toast.success('Expense cancelled')
                  },
                },
              )
            }}
          >
            Cancel expense
          </Button>
        </div>
      </Sheet>
    </>
  )
}

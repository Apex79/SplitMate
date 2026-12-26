import { useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Button, Empty, ErrorState, Field, Sheet } from '../components/ui'
import { useBase, useWorkspaceMutation } from '../lib/workspace'
import { isActiveTransfer, type GroupTransfer } from '../services/debts'
import { person, type Command, type Group, type Workspace } from '../services/workspace'
import { currency, toPaise, upiLink } from '../utils/money'
import { toast } from 'sonner'

export function GroupDebts({ state, group }: { state: Workspace; group: Group }) {
  const mutation = useWorkspaceMutation()
  const base = useBase()
  const plan = state.debtPlans?.[group.id]
  const actor = state.profile.id
  const admin = actor === group.adminId
  const [decision, setDecision] = useState<{ command: Command; title: string; detail: string }>()
  const [error, setError] = useState('')
  const [partial, setPartial] = useState('')
  const locked = useRef(false)
  const reservation = useRef<{ key: string; requestId: string } | null>(null)
  const active = plan?.transfers.find(isActiveTransfer)
  const canDisable = !plan?.transfers.some((t) => isActiveTransfer(t) || t.status === 'confirmed')

  async function execute(command: Command) {
    if (locked.current) return
    if (command.type === 'reserveGroupTransfer') {
      const amount = toPaise(partial)
      if (!Number.isSafeInteger(amount) || amount <= 0 || amount > command.amount) {
        setError('Enter a positive amount no greater than the suggested payment.')
        return
      }
      const key = JSON.stringify([command.version, command.to, amount])
      if (reservation.current?.key !== key)
        reservation.current = { key, requestId: crypto.randomUUID() }
      command = { ...command, amount, requestId: reservation.current.requestId }
    }
    locked.current = true
    setError('')
    try {
      await mutation.mutateAsync(command)
      setDecision(undefined)
      toast.success('Group settlements updated')
    } catch (issue) {
      setError((issue as Error).message)
    } finally {
      locked.current = false
    }
  }

  function changeStatus(
    transfer: GroupTransfer,
    status: 'awaiting' | 'confirmed' | 'rejected' | 'cancelled',
  ) {
    const copy = {
      awaiting: [
        'Mark payment as submitted?',
        'Only submit after sending the exact amount in your UPI app. The receiver must confirm before balances change.',
      ],
      confirmed: [
        'Confirm receipt?',
        'Check your actual UPI account first. Confirmation adjusts this group’s net balances.',
      ],
      rejected: [
        'Reject payment?',
        'Only reject if the money was not received. The group will get a fresh settlement plan.',
      ],
      cancelled: [
        'Cancel this reservation?',
        'Cancel only if you have NOT sent money. If you already paid, submit it for review instead.',
      ],
    }[status]
    setDecision({
      command: { type: 'updateGroupTransfer', groupId: group.id, id: transfer.id, status },
      title: copy[0],
      detail: copy[1],
    })
    setError('')
  }

  function reserve(to: string, amount: number) {
    if (!plan) return
    setPartial((amount / 100).toFixed(2))
    const key = JSON.stringify([plan.version, to, amount])
    if (reservation.current?.key !== key)
      reservation.current = { key, requestId: crypto.randomUUID() }
    const requestId = reservation.current.requestId
    setDecision({
      command: {
        type: 'reserveGroupTransfer',
        groupId: group.id,
        requestId,
        version: plan.version,
        to,
        amount,
      },
      title: 'Prepare this payment?',
      detail:
        'This checks the latest group balances and reserves the payment before showing UPI details. Do not transfer money using an old plan.',
    })
    setError('')
  }

  return (
    <section className="panel form-panel debt-panel">
      <div className="section-row">
        <div>
          <h2>Simplify debts</h2>
          <p className="muted">
            Combine unsettled shares across this group without changing original expenses.
          </p>
        </div>
        {admin && (
          <Button
            variant="outline"
            disabled={mutation.isPending || (!!group.simplifyDebts && !canDisable)}
            onClick={() => {
              setError('')
              setDecision({
                command: { type: 'setDebtMode', groupId: group.id, enabled: !group.simplifyDebts },
                title: group.simplifyDebts
                  ? 'Restore original payments?'
                  : 'Enable simplified settlements?',
                detail: group.simplifyDebts
                  ? 'The group will return to expense-by-expense payments.'
                  : 'First make sure nobody has sent an expense payment without submitting it. All members will use optimized group payments instead of paying each expense separately. Previous records stay intact. Once a group transfer is confirmed, original payment mode cannot be restored.',
              })
            }}
          >
            {group.simplifyDebts ? 'Turn off' : 'Enable'}
          </Button>
        )}
      </div>
      {!group.simplifyDebts ? (
        <p className="muted">
          {admin
            ? 'Currently off. Review any submitted payments first.'
            : 'Currently off. Ask the group admin to enable this feature.'}
        </p>
      ) : !plan ? (
        <ErrorState message="The settlement plan is unavailable. Refresh the group before paying." />
      ) : (
        <>
          <div className="notice">
            Group settlement mode is active. Expense-wise payment records are historical; use this
            plan to pay.
          </div>
          {!canDisable && admin && (
            <p className="muted">
              Original payment mode is locked while a transfer is in progress or after a confirmed
              group transfer.
            </p>
          )}
          <h3>Net balances</h3>
          <div className="list-panel">
            {group.members.map((id) => {
              const net = plan.net[id] ?? 0
              return (
                <div className="list-row" key={id}>
                  <div className="row-main">
                    <strong>
                      {person(state, id).name}
                      {id === actor ? ' (you)' : ''}
                    </strong>
                    <span>{net < 0 ? 'Owes' : net > 0 ? 'Receives' : 'Settled'}</span>
                  </div>
                  <strong
                    className={
                      net < 0 ? 'money negative' : net > 0 ? 'money positive' : 'money muted'
                    }
                  >
                    {currency(Math.abs(net))}
                  </strong>
                </div>
              )
            })}
          </div>
          {active ? (
            <div className="form-stack">
              <h3>Payment in progress</h3>
              <p>
                <strong>{person(state, active.from).name}</strong> pays{' '}
                <strong>{person(state, active.to).name}</strong> ·{' '}
                <strong className="money">{currency(active.amount)}</strong>
              </p>
              <p className="muted">
                {active.status === 'reserved'
                  ? 'Reserved for payment'
                  : 'Awaiting receiver confirmation'}
                . New suggestions resume once this is resolved.
              </p>
              {active.from === actor && active.status === 'reserved' && (
                <>
                  {base === '/demo' && (
                    <div className="notice">Fictional demo UPI details. Do not send money.</div>
                  )}
                  {active.upi && (
                    <ReservedPayment
                      transfer={active}
                      receiver={person(state, active.to).name}
                      demo={base === '/demo'}
                    />
                  )}
                  <div className="action-row">
                    <Button
                      disabled={mutation.isPending}
                      onClick={() => changeStatus(active, 'awaiting')}
                    >
                      Mark payment as submitted
                    </Button>
                    <Button
                      variant="outline"
                      disabled={mutation.isPending}
                      onClick={() => changeStatus(active, 'cancelled')}
                    >
                      Cancel (not paid)
                    </Button>
                  </div>
                </>
              )}
              {active.to === actor && active.status === 'awaiting' && (
                <div className="action-row">
                  <Button
                    disabled={mutation.isPending}
                    onClick={() => changeStatus(active, 'confirmed')}
                  >
                    Confirm receipt
                  </Button>
                  <Button
                    variant="outline"
                    disabled={mutation.isPending}
                    onClick={() => changeStatus(active, 'rejected')}
                  >
                    Reject payment
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <>
              <h3>Suggested payments</h3>
              {plan.suggestions.length ? (
                <div className="list-panel">
                  {plan.suggestions.map((t) => (
                    <div className="list-row" key={t.from + ':' + t.to}>
                      <div className="row-main">
                        <strong>
                          {person(state, t.from).name} → {person(state, t.to).name}
                        </strong>
                        <span>Suggested transfer</span>
                      </div>
                      <strong className="money">{currency(t.amount)}</strong>
                      {t.from === actor && (
                        <Button
                          variant="outline"
                          disabled={mutation.isPending}
                          onClick={() => reserve(t.to, t.amount)}
                        >
                          Prepare payment
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <Empty title="Everyone is settled up" />
              )}
            </>
          )}
          {plan.transfers.some((t) => !isActiveTransfer(t)) && (
            <>
              <h3>Group transfer history</h3>
              <div className="list-panel">
                {plan.transfers
                  .filter((t) => !isActiveTransfer(t))
                  .map((t) => (
                    <div className="list-row" key={t.id}>
                      <div className="row-main">
                        <strong>
                          {person(state, t.from).name} → {person(state, t.to).name}
                        </strong>
                        <span>
                          {t.status}
                          {t.reason ? ' · ' + t.reason : ''}
                        </span>
                      </div>
                      <strong className="money">{currency(t.amount)}</strong>
                    </div>
                  ))}
              </div>
            </>
          )}
        </>
      )}
      {error && !decision && <ErrorState message={error} />}
      <Sheet
        open={Boolean(decision)}
        onOpenChange={(open) => {
          if (!open && !locked.current) {
            setDecision(undefined)
            setError('')
          }
        }}
        title={decision?.title ?? 'Review change'}
        description={decision?.detail ?? ''}
      >
        {decision?.command.type === 'reserveGroupTransfer' && (
          <Field label="Amount to pay (₹)">
            <input
              inputMode="decimal"
              value={partial}
              onChange={(event) => setPartial(event.target.value)}
            />
          </Field>
        )}
        {error && <ErrorState message={error} />}
        <div className="action-row">
          <Button
            variant="outline"
            disabled={mutation.isPending}
            onClick={() => {
              setDecision(undefined)
              setError('')
            }}
          >
            Go back
          </Button>
          <Button
            disabled={mutation.isPending || !decision}
            onClick={() => decision && void execute(decision.command)}
          >
            Confirm
          </Button>
        </div>
      </Sheet>
    </section>
  )
}

function ReservedPayment({
  transfer,
  receiver,
  demo,
}: {
  transfer: GroupTransfer
  receiver: string
  demo: boolean
}) {
  const qr = useRef<SVGSVGElement>(null)
  const uri = transfer.upi ? upiLink(transfer.upi, receiver, transfer.amount) : ''
  if (!uri)
    return <ErrorState message="The reserved UPI details are unavailable. Do not send money." />
  return (
    <div className="form-stack">
      <div className="qr-box">
        <QRCodeSVG
          ref={qr}
          value={uri}
          size={160}
          marginSize={2}
          title="Amount-specific UPI payment QR"
        />
      </div>
      <div className="section-row">
        <span>UPI ID</span>
        <strong>{transfer.upi}</strong>
      </div>
      <div className="action-row">
        {demo ? (
          <Button disabled>Pay using UPI</Button>
        ) : (
          <Button asChild>
            <a href={uri}>Pay using UPI</a>
          </Button>
        )}
        <Button
          variant="outline"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(transfer.upi!)
              toast.success('UPI ID copied')
            } catch {
              toast.error('Copy the UPI ID manually.')
            }
          }}
        >
          Copy UPI ID
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            if (!qr.current) return
            const url = URL.createObjectURL(
              new Blob([new XMLSerializer().serializeToString(qr.current)], {
                type: 'image/svg+xml',
              }),
            )
            const link = document.createElement('a')
            link.href = url
            link.download = 'splitmate-group-payment.svg'
            link.click()
            setTimeout(() => URL.revokeObjectURL(url), 1000)
          }}
        >
          Download QR
        </Button>
      </div>
    </div>
  )
}

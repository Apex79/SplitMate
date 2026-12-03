import { useRef, useState } from 'react'
import { Check, Clipboard, Download, QrCode, Upload, X, Zap } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { Link, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Avatar, Button, Empty, ErrorState, Field, PageHead, Sheet } from '../components/ui'
import { DateText, StatusPill } from '../components/workspace-ui'
import { useBase, useWorkspaceMutation, WorkspaceData } from '../lib/workspace'
import { readImage } from '../services/storage'
import { person, type Expense, type Settlement, type Workspace } from '../services/workspace'
import { currency, upiLink } from '../utils/money'

export function PaymentDetail() {
  const { paymentId } = useParams()
  return (
    <WorkspaceData>
      {(state) => {
        const payment = state.settlements.find(
          (item) => item.id === paymentId && [item.from, item.to].includes(state.profile.id),
        )
        const expense = state.expenses.find((item) => item.id === payment?.expenseId)
        return payment && expense ? (
          <PaymentView state={state} payment={payment} expense={expense} />
        ) : (
          <Empty title="Payment request unavailable" />
        )
      }}
    </WorkspaceData>
  )
}

type Choice = 'awaiting' | 'confirmed' | 'rejected'

function PaymentView({
  state,
  payment,
  expense,
}: {
  state: Workspace
  payment: Settlement
  expense: Expense
}) {
  const base = useBase()
  const group = state.groups.find((item) => item.id === expense.groupId)
  const debtor = person(state, payment.from)
  const receiver = person(state, payment.to)
  const outgoing = payment.from === state.profile.id
  const counterparty = outgoing ? receiver : debtor
  const payable = outgoing && ['pending', 'rejected'].includes(payment.status)
  const reviewable = !outgoing && payment.status === 'awaiting'
  const receivingId = expense.upi
  const uri = receivingId ? upiLink(receivingId, receiver.name, payment.amount) : ''
  const isDemo = base === '/demo'
  const mutation = useWorkspaceMutation()
  const qrSvg = useRef<SVGSVGElement>(null)
  const lock = useRef(false)
  const [decision, setDecision] = useState<Choice | null>(null)
  const [proof, setProof] = useState<string>()
  const [progress, setProgress] = useState<number | null>(null)
  const [fileVersion, setFileVersion] = useState(0)
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')

  async function submit() {
    if (!decision || lock.current) return
    lock.current = true
    setError('')
    try {
      await mutation.mutateAsync({
        type: 'updateSettlement',
        id: payment.id,
        status: decision,
        proof,
        reason: reason.trim() || undefined,
      })
      setDecision(null)
      setProof(undefined)
      setFileVersion((value) => value + 1)
      setReason('')
      toast.success(
        decision === 'awaiting'
          ? 'Payment marked as submitted'
          : decision === 'confirmed'
            ? 'Payment confirmed'
            : 'Payment rejected',
      )
    } catch (issue) {
      setError((issue as Error).message)
    } finally {
      lock.current = false
    }
  }

  function download() {
    const serialized = qrSvg.current && new XMLSerializer().serializeToString(qrSvg.current)
    if (!expense.qr && !serialized) return
    const url =
      expense.qr || URL.createObjectURL(new Blob([serialized!], { type: 'image/svg+xml' }))
    const anchor = document.createElement('a')
    anchor.href = url
    const extension = expense.qr
      ? expense.qr.startsWith('data:image/jpeg')
        ? 'jpg'
        : expense.qr.startsWith('data:image/webp')
          ? 'webp'
          : 'png'
      : 'svg'
    anchor.download = `splitmate-payment-qr.${extension}`
    anchor.click()
    if (!expense.qr) setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <>
      <PageHead
        title={outgoing ? 'Payment details' : 'Incoming payment'}
        detail="Payments are made through UPI and confirmed by the recipient."
      />
      <div className="expense-grid">
        <section className="panel form-panel payment-summary">
          <div className="avatar-row">
            <Avatar name={counterparty.name} src={counterparty.avatar} />
            <div>
              <h2>{counterparty.name}</h2>
              <p className="muted">{outgoing ? 'Recipient' : 'Payment from'}</p>
            </div>
          </div>
          <strong className="payment-amount money">{currency(payment.amount)}</strong>
          <StatusPill status={payment.status} />
          <dl className="summary">
            <div>
              <dt>Expense</dt>
              <dd>
                <Link to={`${base}/expenses/${expense.id}`}>{expense.name}</Link>
              </dd>
            </div>
            <div>
              <dt>Group</dt>
              <dd>{group?.name ?? 'Group'}</dd>
            </div>
            {payment.submittedAt && (
              <div>
                <dt>Submitted</dt>
                <dd>
                  <DateText value={payment.submittedAt} />
                </dd>
              </div>
            )}
            {payment.reason && (
              <div>
                <dt>Rejection reason</dt>
                <dd>{payment.reason}</dd>
              </div>
            )}
          </dl>
          {payment.proof && (
            <div className="proof-view">
              <h3>Submitted payment proof</h3>
              <img src={payment.proof} alt="Submitted payment screenshot" />
            </div>
          )}
          {reviewable && (
            <div className="action-row">
              <Button onClick={() => setDecision('confirmed')}>
                <Check size={17} /> Confirm payment
              </Button>
              <Button variant="outline" onClick={() => setDecision('rejected')}>
                <X size={17} /> Reject payment
              </Button>
            </div>
          )}
        </section>
        {payable && (
          <section className="panel form-panel">
            <h2>
              <QrCode size={19} /> Pay with UPI
            </h2>
            {isDemo && (
              <div className="notice">
                Sample payment details for demonstration. Do not scan or send money.
              </div>
            )}
            {(expense.qr || uri) && (
              <div className="qr-box">
                {expense.qr ? (
                  <img src={expense.qr} alt="Custom receiving QR" />
                ) : (
                  <QRCodeSVG
                    ref={qrSvg}
                    value={uri}
                    size={160}
                    marginSize={2}
                    title="Amount-specific UPI payment QR"
                  />
                )}
              </div>
            )}
            {expense.qr && (
              <p className="muted">Custom receiving QR. Enter the exact amount in your UPI app.</p>
            )}
            {receivingId && (
              <div className="section-row upi-label">
                <span>UPI ID</span>
                <strong>{receivingId}</strong>
              </div>
            )}
            <div className="action-row">
              {uri &&
                (isDemo ? (
                  <Button disabled>
                    <Zap size={17} /> Pay using UPI
                  </Button>
                ) : (
                  <Button asChild>
                    <a href={uri}>
                      <Zap size={17} /> Pay using UPI
                    </a>
                  </Button>
                ))}
              {receivingId && (
                <Button
                  variant="outline"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(receivingId)
                      toast.success('UPI ID copied')
                    } catch {
                      toast.error('Copy the UPI ID manually.')
                    }
                  }}
                >
                  <Clipboard size={16} /> Copy UPI ID
                </Button>
              )}
              {(expense.qr || uri) && (
                <Button variant="outline" onClick={download}>
                  <Download size={16} /> Download QR
                </Button>
              )}
            </div>
            <div className="proof-input">
              <h3>
                <Upload size={17} /> Payment proof (optional)
              </h3>
              <p className="muted">
                JPEG, PNG or WebP, up to 1 MB. Demo screenshots are kept only in this tab’s memory.
              </p>
              <Field label={proof ? 'Replace screenshot' : 'Attach screenshot'}>
                <input
                  key={fileVersion}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={progress !== null || mutation.isPending}
                  onChange={async (event) => {
                    const file = event.target.files?.[0]
                    if (!file) return
                    setProgress(0)
                    setError('')
                    try {
                      setProof(await readImage(file, setProgress))
                    } catch (issue) {
                      setError((issue as Error).message)
                    } finally {
                      setProgress(null)
                    }
                  }}
                />
              </Field>
              {progress !== null && (
                <progress aria-label="Reading screenshot" value={progress} max={100} />
              )}
              {proof && (
                <div className="image-edit">
                  <img src={proof} alt="Screenshot preview" />
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setProof(undefined)
                      setFileVersion((value) => value + 1)
                    }}
                  >
                    Remove proof
                  </Button>
                </div>
              )}
            </div>
            {error && <ErrorState message={error} />}
            <Button
              disabled={progress !== null || mutation.isPending}
              onClick={() => {
                setError('')
                setDecision('awaiting')
              }}
            >
              Mark payment as submitted
            </Button>
          </section>
        )}
      </div>
      <Sheet
        open={Boolean(decision)}
        onOpenChange={(open) => {
          if (!open && !lock.current) {
            setDecision(null)
            setError('')
          }
        }}
        title={
          decision === 'awaiting'
            ? 'Mark payment as submitted?'
            : decision === 'confirmed'
              ? 'Confirm this payment?'
              : 'Reject this payment?'
        }
        description={
          decision === 'awaiting'
            ? 'The recipient will review this submission. Balances update after they confirm it.'
            : decision === 'confirmed'
              ? 'Confirm only after checking the payment in your UPI account.'
              : 'The sender can submit the payment again.'
        }
      >
        {decision === 'rejected' && (
          <Field label="Reason (optional)">
            <textarea
              value={reason}
              maxLength={240}
              onChange={(event) => setReason(event.target.value)}
              rows={3}
            />
          </Field>
        )}
        {error && <ErrorState message={error} />}
        <div className="action-row">
          <Button variant="outline" disabled={mutation.isPending} onClick={() => setDecision(null)}>
            Go back
          </Button>
          <Button
            variant={decision === 'rejected' ? 'danger' : 'primary'}
            disabled={mutation.isPending}
            onClick={() => void submit()}
          >
            {mutation.isPending
              ? 'Saving…'
              : decision === 'awaiting'
                ? 'Submit payment'
                : decision === 'confirmed'
                  ? 'Confirm payment'
                  : 'Reject payment'}
          </Button>
        </div>
      </Sheet>
    </>
  )
}

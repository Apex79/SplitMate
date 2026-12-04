import { useEffect, useState } from 'react'
import { Receipt, Upload } from 'lucide-react'
import { readAttachment, isAttachmentImage, liveBillMaximumBytes } from '../services/storage'
import { billStoragePath, loadExpenseBill } from '../services/bill-storage'
import { Button, ErrorState, Field } from './ui'

function useAttachmentPreview(kind: 'bill' | 'proof', value?: string, liveBill = false) {
  const remote = kind === 'bill' && billStoragePath(value) ? value : undefined
  const [result, setResult] = useState<{ reference: string; image?: string; error?: string }>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!remote) return
    const controller = new AbortController()
    void loadExpenseBill(remote, controller.signal).then(
      (image) => {
        if (!controller.signal.aborted) setResult({ reference: remote, image })
      },
      (error: Error) => {
        if (!controller.signal.aborted) setResult({ reference: remote, error: error.message })
      },
    )
    return () => controller.abort()
  }, [remote, attempt])
  if (remote) {
    const matched = result?.reference === remote ? result : undefined
    return {
      image: matched?.image,
      error: matched?.error,
      loading: !matched,
      retry: () => {
        setResult(undefined)
        setAttempt((previous) => previous + 1)
      },
    }
  }
  return {
    image:
      value && isAttachmentImage(value, liveBill ? liveBillMaximumBytes : undefined)
        ? value
        : undefined,
    loading: false,
  }
}

export function AttachmentInput({
  kind,
  value,
  onChange,
  onBusy,
  disabled,
  liveBill = false,
}: {
  kind: 'bill' | 'proof'
  value?: string
  onChange: (value?: string) => void
  onBusy: (busy: boolean) => void
  disabled?: boolean
  liveBill?: boolean
}) {
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  const bill = kind === 'bill'
  const preview = useAttachmentPreview(kind, value, liveBill)
  return (
    <div className="proof-input">
      <h3>
        <Upload size={17} /> {bill ? 'Original bill (optional)' : 'Payment proof (optional)'}
      </h3>
      <p className="muted">
        {bill
          ? 'Attach the original receipt so the people selected for this expense can review it.'
          : 'Attach a screenshot of your payment for the receiver to review.'}{' '}
        JPEG, PNG or WebP, up to{' '}
        {liveBill
          ? '6 MB. Avoid receipts that show sensitive details.'
          : '1 MB. In the demo, use sample images only.'}
      </p>
      <Field
        label={
          bill
            ? value
              ? 'Replace bill image'
              : 'Attach bill image'
            : value
              ? 'Replace screenshot'
              : 'Attach screenshot'
        }
      >
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={disabled || progress !== null}
          onChange={async (event) => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (!file) return
            setError('')
            setProgress(0)
            onBusy(true)
            try {
              onChange(
                await readAttachment(
                  file,
                  setProgress,
                  liveBill ? liveBillMaximumBytes : undefined,
                ),
              )
            } catch (issue) {
              setError((issue as Error).message)
            } finally {
              onBusy(false)
              setProgress(null)
            }
          }}
        />
      </Field>
      {progress !== null && (
        <progress
          aria-label={bill ? 'Reading bill image' : 'Reading screenshot'}
          value={progress}
          max={100}
        />
      )}
      {error && <ErrorState message={error} />}
      {preview.error && <ErrorState message={preview.error} retry={preview.retry} />}
      {value && (
        <div className="image-edit">
          {preview.image && (
            <img src={preview.image} alt={bill ? 'Bill image preview' : 'Screenshot preview'} />
          )}
          {preview.loading && (
            <p role="status" className="muted">
              Loading receipt…
            </p>
          )}
          <Button
            type="button"
            variant="ghost"
            disabled={disabled || progress !== null}
            onClick={() => {
              setError('')
              onChange(undefined)
            }}
          >
            {bill ? 'Remove bill' : 'Remove proof'}
          </Button>
        </div>
      )}
    </div>
  )
}

export function AttachmentView({
  kind,
  value,
  liveBill = false,
}: {
  kind: 'bill' | 'proof'
  value?: string
  liveBill?: boolean
}) {
  const preview = useAttachmentPreview(kind, value, liveBill)
  if (!preview.image && !preview.loading && !preview.error) return null
  const bill = kind === 'bill'
  return (
    <div className="proof-view">
      <h3>
        {bill && <Receipt size={17} />} {bill ? 'Original bill' : 'Submitted payment proof'}
      </h3>
      {preview.image && (
        <img
          src={preview.image}
          alt={bill ? 'Original expense bill' : 'Submitted payment screenshot'}
        />
      )}
      {preview.loading && (
        <p role="status" className="muted">
          Loading receipt…
        </p>
      )}
      {preview.error && <ErrorState message={preview.error} retry={preview.retry} />}
    </div>
  )
}

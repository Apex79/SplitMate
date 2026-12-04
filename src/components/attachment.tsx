import { useState } from 'react'
import { Receipt, Upload } from 'lucide-react'
import { readAttachment, isAttachmentImage } from '../services/storage'
import { Button, ErrorState, Field } from './ui'

export function AttachmentInput({
  kind,
  value,
  onChange,
  onBusy,
  disabled,
}: {
  kind: 'bill' | 'proof'
  value?: string
  onChange: (value?: string) => void
  onBusy: (busy: boolean) => void
  disabled?: boolean
}) {
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  const bill = kind === 'bill'
  return (
    <div className="proof-input">
      <h3>
        <Upload size={17} /> {bill ? 'Original bill (optional)' : 'Payment proof (optional)'}
      </h3>
      <p className="muted">
        {bill
          ? 'Attach the bill for this expense so group members can see what was split.'
          : 'Attach a screenshot of your payment for the receiver to review.'}{' '}
        JPEG, PNG or WebP, up to 1 MB. In the demo, use sample images only.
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
              onChange(await readAttachment(file, setProgress))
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
      {value && isAttachmentImage(value) && (
        <div className="image-edit">
          <img src={value} alt={bill ? 'Bill image preview' : 'Screenshot preview'} />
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

export function AttachmentView({ kind, value }: { kind: 'bill' | 'proof'; value?: string }) {
  if (!value || !isAttachmentImage(value)) return null
  const bill = kind === 'bill'
  return (
    <div className="proof-view">
      <h3>
        {bill && <Receipt size={17} />} {bill ? 'Original bill' : 'Submitted payment proof'}
      </h3>
      <img src={value} alt={bill ? 'Original expense bill' : 'Submitted payment screenshot'} />
    </div>
  )
}

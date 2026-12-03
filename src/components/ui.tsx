import * as Dialog from '@radix-ui/react-dialog'
import { Slot } from '@radix-ui/react-slot'
import { ArrowRight, CircleAlert, Layers3, LoaderCircle, X } from 'lucide-react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { cva } from 'class-variance-authority'
import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

const buttonVariants = cva('button', {
  variants: {
    variant: {
      primary: 'button-primary',
      outline: 'button-outline',
      ghost: 'button-ghost',
      danger: 'button-danger',
    },
  },
  defaultVariants: { variant: 'primary' },
})

export function Button({
  asChild,
  variant = 'primary',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  asChild?: boolean
  variant?: 'primary' | 'outline' | 'ghost' | 'danger'
}) {
  const Component = asChild ? Slot : 'button'
  return <Component className={twMerge(clsx(buttonVariants({ variant }), className))} {...props} />
}

export function Brand() {
  return (
    <Link to="/" className="brand">
      <span className="brand-mark">
        <Layers3 size={19} strokeWidth={2.4} />
      </span>
      SplitMate<span className="brand-dot">.</span>
    </Link>
  )
}

export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-content">
          <Dialog.Title>{title}</Dialog.Title>
          <Dialog.Description className="muted">{description}</Dialog.Description>
          <Dialog.Close asChild>
            <button className="icon-button dialog-close" aria-label="Close">
              <X size={20} />
            </button>
          </Dialog.Close>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export function Empty({
  title,
  detail,
  to,
  action,
}: {
  title: string
  detail?: string
  to?: string
  action?: string
}) {
  return (
    <div className="empty panel">
      <span className="tile">
        <Layers3 size={22} />
      </span>
      <h3>{title}</h3>
      {detail && <p className="muted">{detail}</p>}
      {to && (
        <Button asChild variant="outline">
          <Link to={to}>
            {action}
            <ArrowRight size={16} />
          </Link>
        </Button>
      )}
    </div>
  )
}

export function ErrorState({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="error-state" role="alert">
      <CircleAlert size={20} />
      <span>{message}</span>
      {retry && (
        <Button variant="outline" onClick={retry}>
          Retry
        </Button>
      )}
    </div>
  )
}

export function Loading() {
  return (
    <div className="loading" role="status" aria-label="Loading">
      <LoaderCircle className="spinner" size={22} />
      <div className="skeleton" />
      <div className="skeleton" />
      <div className="skeleton" />
    </div>
  )
}

export function Avatar({ name, src }: { name: string; src?: string }) {
  return (
    <span className="avatar" aria-hidden="true">
      {src ? (
        <img src={src} alt="" />
      ) : (
        name
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((part) => part[0])
          .join('')
          .toUpperCase()
      )}
    </span>
  )
}

export function Field({
  label,
  error,
  htmlFor,
  children,
}: {
  label: string
  error?: string
  htmlFor?: string
  children: ReactNode
}) {
  const validation = error && (
    <span className="field-error" role="alert">
      {error}
    </span>
  )
  if (htmlFor)
    return (
      <div className="field">
        <label htmlFor={htmlFor}>{label}</label>
        {children}
        {validation}
      </div>
    )
  return (
    <div className="field">
      <label className="field-label">
        <span>{label}</span>
        {children}
      </label>
      {validation}
    </div>
  )
}

export function PageHead({
  title,
  detail,
  children,
}: {
  title: string
  detail?: string
  children?: ReactNode
}) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {detail && <p className="muted">{detail}</p>}
      </div>
      {children && <div className="action-row">{children}</div>}
    </div>
  )
}

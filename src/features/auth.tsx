import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, ArrowRight, Eye, EyeOff, KeyRound, Mail } from 'lucide-react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Brand, Button, ErrorState, Field, Loading } from '../components/ui'
import { useAuth, safeReturn } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { ThemeControl } from '../lib/theme'
import { upiPattern } from '../utils/money'

const email = z.email('Enter a valid email address.')
const strongPassword = z.string().min(8, 'Use at least 8 characters.')
const loginSchema = z.object({ email, password: z.string().min(1, 'Enter your password.') })
const registerSchema = z
  .object({
    email,
    name: z.string().trim().min(2, 'Enter your full name.'),
    password: strongPassword,
    confirm: z.string(),
    terms: z.boolean().refine(Boolean, 'Accept the terms to continue.'),
  })
  .refine((data) => data.password === data.confirm, {
    path: ['confirm'],
    message: 'Passwords do not match.',
  })
const forgotSchema = z.object({ email })
const resetSchema = z
  .object({ password: strongPassword, confirm: z.string() })
  .refine((data) => data.password === data.confirm, {
    path: ['confirm'],
    message: 'Passwords do not match.',
  })
const onboardingSchema = z.object({
  name: z.string().trim().min(2, 'Enter a display name.'),
  upi: z.string().refine((value) => !value || upiPattern.test(value), 'Enter a valid UPI ID.'),
})

type Mode = 'login' | 'register' | 'forgot' | 'reset'
type AuthFields = {
  email?: string
  name?: string
  password?: string
  confirm?: string
  terms?: boolean
}

const copy = {
  login: ['Welcome back', 'Log in to manage your shared expenses.', 'Log in'],
  register: [
    'Create your account',
    'Start splitting shared expenses with friends.',
    'Create account',
  ],
  forgot: [
    'Reset your password',
    'We’ll email you a secure password reset link.',
    'Send reset link',
  ],
  reset: ['Choose a new password', 'Enter and confirm your new password.', 'Update password'],
}

function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="auth-shell">
      <header>
        <Brand />
        <ThemeControl compact />
      </header>
      <main className="auth-main">{children}</main>
    </div>
  )
}

function callback(next: string, recovery = false) {
  return `${window.location.origin}/auth/callback?${new URLSearchParams({ next, ...(recovery ? { recovery: '1' } : {}) })}`
}

export function AuthScreen({ mode }: { mode: Mode }) {
  const [params] = useSearchParams()
  const next = safeReturn(params.get('next'))
  const navigate = useNavigate()
  const { session, loading } = useAuth()
  const [show, setShow] = useState(false)
  const passwordId = useId()
  const submitting = useRef(false)
  const [failure, setFailure] = useState('')
  const [notice, setNotice] = useState('')
  const [googleBusy, setGoogleBusy] = useState(false)
  const {
    register,
    handleSubmit,
    getValues,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<AuthFields>({
    resolver: zodResolver(
      { login: loginSchema, register: registerSchema, forgot: forgotSchema, reset: resetSchema }[
        mode
      ] as z.ZodType<AuthFields, AuthFields>,
    ),
    defaultValues: { terms: false },
  })
  const [title, detail, action] = copy[mode]
  if (session && (mode === 'login' || mode === 'register')) return <Navigate to={next} replace />
  const recoveryMatches = Boolean(
    session && sessionStorage.getItem('splitmate-recovery') === session.user.id,
  )
  const actionable = Boolean(supabase && (mode !== 'reset' || recoveryMatches))

  async function submit(values: AuthFields) {
    if (!supabase || submitting.current) return
    submitting.current = true
    setFailure('')
    setNotice('')
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email: values.email!,
          password: values.password!,
        })
        if (error) throw error
      } else if (mode === 'register') {
        const { data, error } = await supabase.auth.signUp({
          email: values.email!,
          password: values.password!,
          options: { data: { full_name: values.name }, emailRedirectTo: callback(next) },
        })
        if (error) throw error
        if (!data.session)
          setNotice(
            'Check your email for a verification link. Open it in this browser to finish signing up.',
          )
      } else if (mode === 'forgot') {
        const { error } = await supabase.auth.resetPasswordForEmail(values.email!, {
          redirectTo: callback('/app', true),
        })
        if (error) throw error
        setNotice(
          'If an account exists for this address, you’ll receive a reset link. Open it in this browser.',
        )
      } else {
        const { error } = await supabase.auth.updateUser({ password: values.password! })
        if (error) throw error
        sessionStorage.removeItem('splitmate-recovery')
        navigate('/app', { replace: true })
      }
    } catch (error) {
      setFailure(error instanceof Error ? error.message : 'Something went wrong. Try again.')
    } finally {
      submitting.current = false
    }
  }

  async function google() {
    if (!supabase || googleBusy || submitting.current) return
    if (mode === 'register' && !getValues('terms')) {
      setError('terms', { message: 'Accept the terms to continue.' }, { shouldFocus: true })
      return
    }
    clearErrors()
    setFailure('')
    setGoogleBusy(true)
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: callback(next) },
      })
      if (error) throw error
    } catch (error) {
      setFailure(error instanceof Error ? error.message : 'Google sign-in could not start.')
      setGoogleBusy(false)
    }
  }

  const signup = mode === 'register'
  const showEmail = mode !== 'reset'
  const showPassword = mode !== 'forgot'
  return (
    <AuthShell>
      <div className="auth-card panel">
        <Link className="back-link" to={mode === 'forgot' || mode === 'reset' ? '/login' : '/'}>
          <ArrowLeft size={16} />{' '}
          {mode === 'forgot' || mode === 'reset' ? 'Back to log in' : 'Back to SplitMate'}
        </Link>
        <span className="tile">
          <KeyRound size={22} />
        </span>
        <h1>{title}</h1>
        <p className="muted">{detail}</p>
        {!supabase && (
          <div className="notice">
            Account access needs a configured Supabase project.{' '}
            <Link to="/demo">
              Open the app demo <ArrowRight size={13} />
            </Link>
          </div>
        )}
        {mode === 'reset' && supabase && !loading && !recoveryMatches && (
          <div className="notice">
            Open a valid recovery link first. <Link to="/forgot-password">Request a new link</Link>
          </div>
        )}
        {failure && <ErrorState message={failure} />}
        {notice && (
          <div className="notice" role="status">
            <Mail size={18} />
            {notice}
          </div>
        )}
        <form noValidate onSubmit={handleSubmit(submit)} className="form-stack">
          {signup && (
            <Field label="Full name" error={errors.name?.message}>
              <input
                autoComplete="name"
                {...register('name')}
                aria-invalid={Boolean(errors.name)}
              />
            </Field>
          )}
          {showEmail && (
            <Field label="Email" error={errors.email?.message}>
              <input
                type="email"
                autoComplete="email"
                {...register('email')}
                aria-invalid={Boolean(errors.email)}
              />
            </Field>
          )}
          {showPassword && (
            <Field label="Password" htmlFor={passwordId} error={errors.password?.message}>
              <span className="password-field">
                <input
                  id={passwordId}
                  type={show ? 'text' : 'password'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  {...register('password')}
                  aria-invalid={Boolean(errors.password)}
                />
                <button
                  type="button"
                  className="icon-button"
                  aria-label={show ? 'Hide password' : 'Show password'}
                  onClick={() => setShow(!show)}
                >
                  {show ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </span>
            </Field>
          )}
          {(signup || mode === 'reset') && (
            <Field label="Confirm password" error={errors.confirm?.message}>
              <input
                type={show ? 'text' : 'password'}
                autoComplete="new-password"
                {...register('confirm')}
                aria-invalid={Boolean(errors.confirm)}
              />
            </Field>
          )}
          {signup && (
            <div>
              <label className="checkbox-row">
                <input type="checkbox" {...register('terms')} /> I agree to the{' '}
                <Link to="/terms">Terms</Link> and <Link to="/privacy">Privacy Policy</Link>.
              </label>
              {errors.terms && (
                <p className="field-error" role="alert">
                  {errors.terms.message}
                </p>
              )}
            </div>
          )}
          {mode === 'login' && (
            <Link className="form-link" to="/forgot-password">
              Forgot password?
            </Link>
          )}
          <Button disabled={!actionable || isSubmitting || googleBusy} type="submit">
            {isSubmitting ? 'Working…' : action}
            <ArrowRight size={16} />
          </Button>
        </form>
        {(mode === 'login' || signup) && (
          <>
            <div className="auth-divider">or</div>
            <Button
              className="w-full"
              variant="outline"
              disabled={!supabase || googleBusy || isSubmitting}
              onClick={google}
            >
              {googleBusy ? 'Opening Google…' : 'Continue with Google'}
            </Button>
            <p className="auth-footer muted">
              {signup ? 'Already have an account?' : 'New to SplitMate?'}{' '}
              <Link to={`${signup ? '/login' : '/register'}?next=${encodeURIComponent(next)}`}>
                {signup ? 'Log in' : 'Create an account'}
              </Link>
            </p>
          </>
        )}
      </div>
    </AuthShell>
  )
}

const exchanges = new Map<
  string,
  Promise<{ error: Error | null; userId?: string; recovery?: boolean }>
>()
function exchange(code: string) {
  if (!supabase)
    return Promise.resolve({
      error: new Error('Supabase is not configured.'),
      userId: undefined,
      recovery: false,
    })
  if (!exchanges.has(code))
    exchanges.set(
      code,
      supabase.auth.exchangeCodeForSession(code).then(({ data, error }) => ({
        error,
        userId: data.user?.id,
        recovery: 'redirectType' in data && data.redirectType === 'recovery',
      })),
    )
  return exchanges.get(code)!
}

export function AuthCallback() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [failure, setFailure] = useState('')
  const code = params.get('code')
  const next = safeReturn(params.get('next'))
  const recovery = params.get('recovery') === '1'
  const providerError = params.get('error_description') || params.get('error')
  useEffect(() => {
    if (!code || providerError) return
    let active = true
    void exchange(code)
      .then(({ error, userId, recovery: verifiedRecovery }) => {
        if (!active) return
        exchanges.delete(code)
        if (error) {
          setFailure(error.message)
          return
        }
        if (recovery && !verifiedRecovery) {
          setFailure('This link is not a password recovery link.')
          return
        }
        if (verifiedRecovery && userId) sessionStorage.setItem('splitmate-recovery', userId)
        navigate(verifiedRecovery ? '/reset-password' : next, { replace: true })
      })
      .catch(() => {
        if (active) {
          exchanges.delete(code)
          setFailure('Authentication could not be completed.')
        }
      })
    return () => {
      active = false
    }
  }, [code, next, providerError, recovery, navigate])
  const error =
    providerError ||
    failure ||
    (!code ? 'This authentication link is missing a code or has expired.' : '')
  return (
    <AuthShell>
      {error ? (
        <div className="auth-card panel">
          <h1>Authentication link</h1>
          <ErrorState message={error} />
          <Button asChild>
            <Link to="/login">Back to log in</Link>
          </Button>
        </div>
      ) : (
        <Loading />
      )}
    </AuthShell>
  )
}

export function Onboarding() {
  const { session } = useAuth()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [failure, setFailure] = useState('')
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(onboardingSchema),
    defaultValues: { name: String(session?.user.user_metadata.full_name ?? ''), upi: '' },
  })
  const next = safeReturn(params.get('next'))
  async function submit({ name, upi }: z.infer<typeof onboardingSchema>) {
    if (!supabase) return
    setFailure('')
    const { error } = await supabase.auth.updateUser({
      data: { full_name: name, upi_id: upi, onboarded: true },
    })
    if (error) setFailure(error.message)
    else navigate(next, { replace: true })
  }
  return (
    <AuthShell>
      <div className="auth-card panel">
        <h1>Set up your profile</h1>
        <p className="muted">
          Add a display name and, optionally, a UPI ID. You can add payment details later from
          Profile.
        </p>
        <form className="form-stack" onSubmit={handleSubmit(submit)}>
          <Field label="Display name" error={errors.name?.message}>
            <input {...register('name')} />
          </Field>
          <Field label="Receiving UPI ID (optional)" error={errors.upi?.message}>
            <input placeholder="name@bank" {...register('upi')} />
          </Field>
          <p className="muted">
            Profile photos and custom QR uploads can be added once private storage is configured.
          </p>
          {failure && <ErrorState message={failure} />}
          <Button disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : 'Continue'}
            <ArrowRight size={16} />
          </Button>
        </form>
      </div>
    </AuthShell>
  )
}

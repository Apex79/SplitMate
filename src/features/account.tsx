import { useEffect, useRef, useState } from 'react'
import { Bell, BellOff, LogOut, Smartphone } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { z } from 'zod'
import { Avatar, Button, ErrorState, Field, PageHead } from '../components/ui'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { ThemeControl } from '../lib/theme'
import { useBase, useWorkspaceMutation, WorkspaceData } from '../lib/workspace'
import { readImage } from '../services/storage'
import {
  enablePush,
  hasPushBackend,
  isPushSubscribed,
  pushPermission,
  removePushSubscription,
  showLocalTestNotification,
} from '../services/push'
import type { Profile as ProfileData } from '../services/workspace'
import { upiPattern } from '../utils/money'

const schema = z.object({
  name: z.string().trim().min(2, 'Enter a name with at least 2 characters.').max(70),
  upi: z
    .string()
    .trim()
    .refine((value) => !value || upiPattern.test(value), 'Enter a valid UPI ID.'),
})

function useSessionProfile() {
  const { session } = useAuth()
  const user = session?.user
  const metadata = user?.user_metadata
  return {
    id: user?.id ?? '',
    name: String(metadata?.full_name ?? ''),
    email: user?.email ?? '',
    avatar:
      typeof metadata?.avatar_url === 'string' && /^https:\/\//.test(metadata.avatar_url)
        ? metadata.avatar_url
        : undefined,
    upi: String(metadata?.upi_id ?? ''),
    notifications: metadata?.notifications !== false,
    reminders: metadata?.reminders !== false,
  }
}

export function Profile() {
  const base = useBase()
  const sessionProfile = useSessionProfile()
  return (
    <>
      <PageHead title="Profile" detail="Manage your identity and default receiving details.">
        <Button asChild variant="outline">
          <Link to={base + '/settings'}>Settings</Link>
        </Button>
      </PageHead>
      {base === '/demo' ? (
        <WorkspaceData>{(state) => <ProfileForm profile={state.profile} demo />}</WorkspaceData>
      ) : (
        <ProfileForm profile={sessionProfile} demo={false} />
      )}
    </>
  )
}

function ProfileForm({ profile, demo }: { profile: ProfileData; demo: boolean }) {
  const mutation = useWorkspaceMutation()
  const [avatar, setAvatar] = useState(profile.avatar)
  const [qr, setQr] = useState(profile.qr)
  const [failure, setFailure] = useState('')
  const [uploading, setUploading] = useState(false)
  const lock = useRef(false)
  const {
    register,
    handleSubmit,
    formState: { isSubmitting, errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { name: profile.name, upi: profile.upi ?? '' },
  })
  async function save(data: z.infer<typeof schema>) {
    if (lock.current || uploading) return
    lock.current = true
    setFailure('')
    try {
      if (demo) await mutation.mutateAsync({ type: 'saveProfile', data: { ...data, avatar, qr } })
      else if (supabase) {
        const { error } = await supabase.auth.updateUser({
          data: { full_name: data.name, upi_id: data.upi },
        })
        if (error) throw error
      }
      toast.success('Profile saved')
    } catch (error) {
      setFailure((error as Error).message)
    } finally {
      lock.current = false
    }
  }

  async function pick(file: File | undefined, apply: (url: string) => void) {
    if (!file) return
    setUploading(true)
    setFailure('')
    try {
      apply(await readImage(file))
    } catch (error) {
      setFailure((error as Error).message)
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="panel form-panel narrow-panel">
      <div className="avatar-row">
        <Avatar name={profile.name || 'Account'} src={avatar} />
        <div>
          <h2>{profile.name || 'Your account'}</h2>
          <p className="muted">{profile.email}</p>
        </div>
      </div>
      <form className="form-stack" noValidate onSubmit={handleSubmit(save)}>
        <Field label="Full name" error={errors.name?.message}>
          <input {...register('name')} />
        </Field>
        <Field label="Email">
          <input value={profile.email} type="email" readOnly />
        </Field>
        <Field label="Default receiving UPI ID" error={errors.upi?.message}>
          <input placeholder="name@bank" {...register('upi')} />
        </Field>
        {demo ? (
          <>
            <Field label="Profile picture">
              <input
                disabled={uploading}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) => void pick(event.target.files?.[0], setAvatar)}
              />
            </Field>
            {avatar && (
              <Button variant="outline" type="button" onClick={() => setAvatar(undefined)}>
                Remove profile picture
              </Button>
            )}
            <Field label="Custom receiving QR">
              <input
                disabled={uploading}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) => void pick(event.target.files?.[0], setQr)}
              />
            </Field>
            {qr && (
              <div className="image-edit">
                <img src={qr} alt="Receiving QR preview" />
                <Button variant="outline" type="button" onClick={() => setQr(undefined)}>
                  Remove QR
                </Button>
              </div>
            )}
          </>
        ) : (
          <p className="muted">
            Profile picture and custom QR uploads require the approved storage integration.
          </p>
        )}
        {failure && <ErrorState message={failure} />}
        <Button disabled={isSubmitting || uploading}>
          {isSubmitting ? 'Saving…' : 'Save profile'}
        </Button>
      </form>
    </div>
  )
}

export function Settings() {
  const base = useBase()
  const sessionProfile = useSessionProfile()
  return (
    <>
      <PageHead title="Settings" detail="Set your theme, reminders, and account preferences." />
      <div className="settings-stack">
        <section className="panel form-panel">
          <h2>Appearance</h2>
          <ThemeControl />
        </section>
        {base === '/demo' ? (
          <WorkspaceData>{(state) => <Preferences demo profile={state.profile} />}</WorkspaceData>
        ) : (
          <Preferences demo={false} profile={sessionProfile} />
        )}
        <PushSettings demo={base === '/demo'} />
        <section className="panel form-panel">
          <h2>Install SplitMate</h2>
          <p className="muted">
            <Smartphone size={16} className="inline" /> In a supported browser, open its menu and
            select Install or Add to Home Screen.
          </p>
        </section>
        <AccountLinks demo={base === '/demo'} />
      </div>
    </>
  )
}

function Preferences({ profile, demo }: { profile: ProfileData; demo: boolean }) {
  const mutation = useWorkspaceMutation()
  const [saving, setSaving] = useState(false)
  async function update(field: 'notifications' | 'reminders', value: boolean) {
    setSaving(true)
    try {
      if (demo) await mutation.mutateAsync({ type: 'saveProfile', data: { [field]: value } })
      else if (supabase) {
        const { error } = await supabase.auth.updateUser({ data: { [field]: value } })
        if (error) throw error
      }
      toast.success('Preference saved')
    } catch (error) {
      if (!demo) toast.error((error as Error).message)
    } finally {
      setSaving(false)
    }
  }
  return (
    <section className="panel form-panel">
      <h2>Notifications and reminders</h2>
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={profile.notifications}
          disabled={saving}
          onChange={(event) => void update('notifications', event.target.checked)}
        />{' '}
        In-app notifications
      </label>
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={profile.reminders}
          disabled={saving}
          onChange={(event) => void update('reminders', event.target.checked)}
        />{' '}
        In-app payment reminders
      </label>
      <p className="muted">
        This preference is separate from automatic reminders sent to a device you opt in below.
      </p>
    </section>
  )
}

function PushSettings({ demo }: { demo: boolean }) {
  const [permission, setPermission] = useState(pushPermission)
  const [enabled, setEnabled] = useState(false)
  const [working, setWorking] = useState(false)
  const [status, setStatus] = useState('')
  const remoteAvailable = !demo && hasPushBackend()

  useEffect(() => {
    if (!remoteAvailable) return
    let active = true
    void isPushSubscribed()
      .then((subscribed) => {
        if (active) setEnabled(subscribed)
      })
      .catch(() => {
        if (active) setStatus('Device status could not be checked.')
      })
    return () => {
      active = false
    }
  }, [remoteAvailable])

  async function change(action: 'enable' | 'disable' | 'test') {
    setWorking(true)
    setStatus('')
    try {
      if (action === 'enable') {
        await enablePush()
        setEnabled(true)
        setStatus('Automatic reminders are on for this device.')
      } else if (action === 'disable') {
        await removePushSubscription()
        setEnabled(false)
        setStatus('Automatic reminders are off for this device.')
      } else {
        await showLocalTestNotification()
        setStatus('Local test shown. No remote push was sent.')
      }
    } catch (error) {
      setStatus((error as Error).message)
    } finally {
      setPermission(pushPermission())
      setWorking(false)
    }
  }

  return (
    <section className="panel form-panel">
      <h2>Push notifications</h2>
      <p className="muted">
        {demo
          ? 'This preview can show a local test on your device. Demo expenses never send remote reminders.'
          : 'Opt in on each device for new-expense alerts, requests to review incoming payments, and overdue reminders, even when SplitMate is closed. Payments awaiting review or already confirmed won’t get overdue reminders.'}
      </p>
      {!demo && !remoteAvailable && (
        <p className="muted">Automatic delivery is not configured for this build.</p>
      )}
      <p role="status">
        Browser permission: <strong>{permission}</strong>
        {remoteAvailable && (
          <>
            {' '}
            · Device reminders: <strong>{enabled ? 'on' : 'off'}</strong>
          </>
        )}
      </p>
      <div className="action-row">
        {remoteAvailable && (
          <Button
            variant="outline"
            disabled={
              working || permission === 'unsupported' || (!enabled && permission === 'denied')
            }
            onClick={() => void change(enabled ? 'disable' : 'enable')}
          >
            {enabled ? <BellOff size={16} /> : <Bell size={16} />}
            {enabled ? 'Turn off on this device' : 'Enable automatic reminders'}
          </Button>
        )}
        <Button
          variant="outline"
          disabled={working || permission === 'unsupported' || permission === 'denied'}
          onClick={() => void change('test')}
        >
          <Bell size={16} /> Show local test notification
        </Button>
      </div>
      {status && <p role="status">{status}</p>}
      <p className="muted">
        On iPhone, add SplitMate to your Home Screen and open it there to enable notifications.
      </p>
    </section>
  )
}

function AccountLinks({ demo }: { demo: boolean }) {
  const navigate = useNavigate()
  return (
    <section className="panel form-panel">
      <h2>Account</h2>
      <div className="action-row">
        <Button asChild variant="outline">
          <Link to="/privacy">Privacy policy</Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/terms">Terms</Link>
        </Button>
        {!demo && (
          <Button asChild variant="outline">
            <Link to="/forgot-password">Reset password</Link>
          </Button>
        )}
        {demo ? (
          <Button asChild variant="outline">
            <Link to="/">Exit demo</Link>
          </Button>
        ) : (
          <Button
            variant="outline"
            onClick={async () => {
              try {
                await removePushSubscription()
                const result = await supabase?.auth.signOut()
                if (result?.error) throw result.error
                navigate('/', { replace: true })
              } catch (error) {
                toast.error((error as Error).message)
              }
            }}
          >
            <LogOut size={16} /> Log out
          </Button>
        )}
      </div>
    </section>
  )
}

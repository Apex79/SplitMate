import { useRef, useState } from 'react'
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
import { requestPushPermission, removePushSubscription } from '../services/push'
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
        <PushSettings />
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
        Payment reminders
      </label>
      <p className="muted">Background reminders require the notification backend.</p>
    </section>
  )
}

function PushSettings() {
  const [permission, setPermission] = useState(() =>
    'Notification' in window ? Notification.permission : 'unsupported',
  )
  const [working, setWorking] = useState(false)
  return (
    <section className="panel form-panel">
      <h2>Push notifications</h2>
      <p className="muted">
        Get payment and reminder alerts on this device once background delivery is available.
        Allowing browser permission alone does not subscribe this device.
      </p>
      <p role="status">
        Browser permission: <strong>{permission}</strong>
      </p>
      <div className="action-row">
        <Button
          variant="outline"
          disabled={working || permission === 'unsupported' || permission === 'granted'}
          onClick={async () => {
            setWorking(true)
            try {
              setPermission(await requestPushPermission())
            } catch (error) {
              toast.error((error as Error).message)
            } finally {
              setWorking(false)
            }
          }}
        >
          <Bell size={16} /> Allow browser permission
        </Button>
        <Button
          variant="outline"
          disabled={working || permission === 'unsupported'}
          onClick={async () => {
            setWorking(true)
            try {
              await removePushSubscription()
              toast.info(
                'No active subscription on this device. You can change browser permission in site settings.',
              )
            } catch (error) {
              toast.error((error as Error).message)
            } finally {
              setWorking(false)
            }
          }}
        >
          <BellOff size={16} /> Disable subscription
        </Button>
      </div>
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
              const result = await supabase?.auth.signOut()
              if (result?.error) toast.error(result.error.message)
              else navigate('/', { replace: true })
            }}
          >
            <LogOut size={16} /> Log out
          </Button>
        )}
      </div>
    </section>
  )
}

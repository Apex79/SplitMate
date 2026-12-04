import { supabase } from '../lib/supabase'

const publicKey = import.meta.env.VITE_WEB_PUSH_PUBLIC_KEY?.trim()
const registrationError =
  'Install or open SplitMate on its secure preview or production URL, then try again.'

export function hasPushBackend() {
  return Boolean(supabase && publicKey)
}

export function pushPermission() {
  return 'Notification' in window && 'serviceWorker' in navigator
    ? Notification.permission
    : 'unsupported'
}

export function decodeVapidPublicKey(value: string) {
  if (!/^[\w-]{87}$/.test(value)) throw new Error('Web Push is not configured correctly.')
  const bytes = Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/') + '='), (c) =>
    c.charCodeAt(0),
  )
  if (bytes.length !== 65 || bytes[0] !== 4)
    throw new Error('Web Push is not configured correctly.')
  return bytes
}

async function registration() {
  if (!('serviceWorker' in navigator)) throw new Error(registrationError)
  const worker = await navigator.serviceWorker.getRegistration()
  if (!worker?.active) throw new Error(registrationError)
  return worker
}

export async function requestPushPermission() {
  if (pushPermission() === 'unsupported')
    throw new Error('Notifications are not available in this browser.')
  return Notification.permission === 'granted' ? 'granted' : Notification.requestPermission()
}

export async function isPushSubscribed() {
  if (!hasPushBackend() || !supabase || !('serviceWorker' in navigator)) return false
  const worker = await navigator.serviceWorker.getRegistration()
  const subscription = await worker?.pushManager?.getSubscription()
  if (!subscription) return false
  const { data, error } = await supabase.rpc('splitmate_push_registered', {
    p_endpoint: subscription.endpoint,
  })
  if (error) throw new Error('Could not check the device opt-in. Try again.')
  return data === true
}

type BrowserPushFields = Pick<PushSubscription, 'endpoint' | 'getKey' | 'toJSON'>

function encodePushKey(raw: ArrayBuffer | null, fallback: string | undefined, byteLength: number) {
  let bytes = raw ? new Uint8Array(raw) : undefined
  if (!bytes && fallback && /^[A-Za-z0-9_+/-]+={0,2}$/.test(fallback)) {
    const base64 = fallback.replaceAll('-', '+').replaceAll('_', '/').replace(/=+$/, '')
    if (base64.length % 4 === 1) return undefined
    bytes = Uint8Array.from(atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4)), (c) =>
      c.charCodeAt(0),
    )
  }
  if (!bytes || bytes.length !== byteLength || (byteLength === 65 && bytes[0] !== 4))
    return undefined
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
}

export function normalizePushSubscription(subscription: BrowserPushFields) {
  const stored = subscription.toJSON()
  return {
    endpoint: subscription.endpoint || stored.endpoint,
    p256dh: encodePushKey(subscription.getKey('p256dh'), stored.keys?.p256dh, 65),
    auth: encodePushKey(subscription.getKey('auth'), stored.keys?.auth, 16),
  }
}

export function pushSetupDiagnostic({
  endpoint,
  p256dh,
  auth,
}: ReturnType<typeof normalizePushSubscription>) {
  let provider = 'unknown'
  let shape = 'invalid'
  if (endpoint) {
    try {
      const url = new URL(endpoint)
      const host = url.hostname
      if (/^[a-z0-9.-]{1,100}$/.test(host)) provider = host
      if (
        url.protocol === 'https:' &&
        !url.port &&
        !url.username &&
        !url.password &&
        !url.hash &&
        !url.search
      ) {
        const prefix =
          (host === 'fcm.googleapis.com' && /^\/(wp|fcm\/send)\//.exec(url.pathname)?.[0]) ||
          (host === 'jmt17.google.com' && url.pathname.startsWith('/fcm/send/') && '/fcm/send/') ||
          (host === 'updates.push.services.mozilla.com' &&
            url.pathname.startsWith('/wpush/v2/') &&
            '/wpush/v2/') ||
          (host === 'web.push.apple.com' && '/')
        shape = prefix
          ? `${prefix}${/^[A-Za-z0-9_:.%/+~=-]+$/.test(url.pathname.slice(prefix.length)) ? 'valid' : 'other'}`
          : 'unrecognized'
      }
    } catch {
      // Diagnostics never include the endpoint itself, its token, or either encryption key.
    }
  }
  return `Push setup: ${provider} · route ${shape} · keys ${p256dh && auth ? 'valid' : 'invalid'}`
}

export async function enablePush() {
  if (!supabase || !publicKey || !('PushManager' in window))
    throw new Error('Remote Web Push is not available for this browser or build.')
  // Keep permission request directly in the click gesture for mobile Safari.
  const permission = await requestPushPermission()
  if (permission !== 'granted')
    throw new Error('Allow notifications in your browser settings first.')
  const key = decodeVapidPublicKey(publicKey)
  const worker = await registration()
  const existing = await worker.pushManager.getSubscription()
  const existingKey = existing?.options.applicationServerKey
  const matching =
    existingKey &&
    new Uint8Array(existingKey).every((byte, i) => byte === key[i]) &&
    existingKey.byteLength === key.byteLength
  if (existing && !matching) {
    await removePushSubscription()
  }
  const reused = matching ? existing : null
  const subscription =
    reused ??
    (await worker.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    }))
  let details: ReturnType<typeof normalizePushSubscription> | undefined
  try {
    details = normalizePushSubscription(subscription)
    const { endpoint, p256dh, auth } = details
    if (!endpoint || !p256dh || !auth) throw new Error('Invalid subscription.')
    const { error } = await supabase.rpc('splitmate_push_register', {
      p_endpoint: endpoint,
      p_p256dh: p256dh,
      p_auth: auth,
    })
    if (error) throw error
  } catch (error) {
    if (!reused) await subscription.unsubscribe().catch(() => false)
    if (
      details &&
      (!details.endpoint ||
        !details.p256dh ||
        !details.auth ||
        (typeof error === 'object' && error && 'code' in error && error.code === '23514'))
    )
      throw new Error(
        `SplitMate could not register this browser’s push subscription. ${pushSetupDiagnostic(details)}`,
        { cause: error },
      )
    throw new Error('Could not enable automatic reminders for this device. Try again.', {
      cause: error,
    })
  }
}

export async function removePushSubscription() {
  if (!('serviceWorker' in navigator)) return
  const worker = await navigator.serviceWorker.getRegistration()
  const subscription = await worker?.pushManager?.getSubscription()
  if (!subscription) return
  try {
    if (supabase && publicKey) {
      const { error } = await supabase.rpc('splitmate_push_unregister', {
        p_endpoint: subscription.endpoint,
      })
      if (error) throw error
    }
  } catch {
    // Revoking the provider endpoint also stops delivery while offline.
    if (await subscription.unsubscribe().catch(() => false)) return
    throw new Error('Could not disable this device. Try again or revoke browser permission.')
  }
  await subscription.unsubscribe().catch(() => false)
}

export async function showLocalTestNotification() {
  if ((await requestPushPermission()) !== 'granted')
    throw new Error('Browser notification permission was not granted.')
  const worker = await registration()
  const active = worker.active
  if (!active) throw new Error(registrationError)
  const channel = new MessageChannel()
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => finish(false), 4000)
    function finish(ok: boolean) {
      window.clearTimeout(timer)
      channel.port1.close()
      if (ok) resolve()
      else reject(new Error('The notification worker is not ready. Reload and try again.'))
    }
    channel.port1.onmessage = (event) => finish(event.data?.ok === true)
    active.postMessage({ type: 'SPLITMATE_LOCAL_PUSH_TEST' }, [channel.port2])
  })
}

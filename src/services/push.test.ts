import { afterEach, describe, expect, it, vi } from 'vitest'
import { normalizePushSubscription, pushSetupDiagnostic, showLocalTestNotification } from './push'

const endpoint = 'https://fcm.googleapis.com/wp/private-device-token'
const publicBytes = Uint8Array.from([4, ...Array<number>(64).fill(254)])
const authBytes = Uint8Array.from(Array<number>(16).fill(255))

function fixture(raw: boolean) {
  const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
  return {
    endpoint,
    getKey: (name: PushEncryptionKeyName) =>
      raw ? (name === 'p256dh' ? publicBytes.buffer : authBytes.buffer) : null,
    toJSON: () => ({ endpoint, keys: { p256dh: b64(publicBytes), auth: b64(authBytes) } }),
  }
}

describe('browser push registration', () => {
  it('uses the browser’s binary keys and encodes unpadded base64url', () => {
    const fields = normalizePushSubscription(fixture(true))
    expect(fields.endpoint).toBe(endpoint)
    expect(fields.p256dh).toMatch(/^B[A-Za-z0-9_-]{86}$/)
    expect(fields.auth).toMatch(/^[A-Za-z0-9_-]{22}$/)
  })

  it('normalizes padded JSON keys when raw keys are unavailable', () => {
    expect(normalizePushSubscription(fixture(false))).toEqual(
      normalizePushSubscription(fixture(true)),
    )
  })

  it('does not include device tokens, arbitrary paths or keys in diagnostics', () => {
    const fields = normalizePushSubscription(fixture(true))
    const diagnostic = pushSetupDiagnostic(fields)
    expect(diagnostic).toContain('fcm.googleapis.com · route /wp/valid · keys valid')
    expect(diagnostic).not.toContain('private-device-token')
    expect(diagnostic).not.toContain(fields.p256dh)
    expect(diagnostic).not.toContain(fields.auth)
    expect(
      pushSetupDiagnostic({
        ...fields,
        endpoint: 'https://fcm.googleapis.com/wp/private-device-token?q=secret',
      }),
    ).toContain('route invalid')
  })
})

describe('local notification test', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  function mockDevice({ permission = 'granted', active = true, path = '/app/settings' } = {}) {
    const showNotification = vi.fn().mockResolvedValue(undefined)
    const ready = { active: { state: 'activated' }, showNotification }
    const getRegistration = vi.fn().mockResolvedValue(active ? ready : { active: null })
    vi.stubGlobal('Notification', {
      permission,
      requestPermission: vi.fn().mockResolvedValue(permission),
    })
    vi.stubGlobal('window', {
      Notification: globalThis.Notification,
      location: { pathname: path },
      setTimeout,
      clearTimeout,
    })
    vi.stubGlobal('navigator', {
      serviceWorker: { getRegistration, ready: Promise.resolve(ready) },
    })
    return { showNotification, ready, getRegistration }
  }

  it('uses the active registration directly and routes app test clicks to settings', async () => {
    const device = mockDevice()
    await showLocalTestNotification()
    expect(device.showNotification).toHaveBeenCalledExactlyOnceWith(
      'SplitMate local test',
      expect.objectContaining({
        tag: 'splitmate-local-test',
        data: { type: 'splitmate-app-test' },
      }),
    )
  })

  it('waits for a restarting worker instead of failing on a four-second handshake', async () => {
    vi.useFakeTimers()
    const device = mockDevice({ active: false, path: '/demo/settings' })
    vi.stubGlobal('navigator', {
      serviceWorker: {
        getRegistration: device.getRegistration,
        ready: new Promise((resolve) => setTimeout(() => resolve(device.ready), 6000)),
      },
    })
    const pending = showLocalTestNotification()
    await vi.advanceTimersByTimeAsync(4000)
    expect(device.showNotification).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(2000)
    await pending
    expect(device.showNotification).toHaveBeenCalledExactlyOnceWith(
      'SplitMate local test',
      expect.objectContaining({ data: { type: 'splitmate-demo-test' } }),
    )
  })

  it('reports a genuinely unready registration instead of waiting forever', async () => {
    vi.useFakeTimers()
    const device = mockDevice({ active: false })
    vi.stubGlobal('navigator', {
      serviceWorker: { getRegistration: device.getRegistration, ready: new Promise(() => {}) },
    })
    const result = expect(showLocalTestNotification()).rejects.toThrow('still starting')
    await vi.advanceTimersByTimeAsync(15000)
    await result
    expect(device.showNotification).not.toHaveBeenCalled()
  })

  it('reports permission denial without trying to display a notification', async () => {
    const device = mockDevice({ permission: 'denied' })
    await expect(showLocalTestNotification()).rejects.toThrow('permission was not granted')
    expect(device.showNotification).not.toHaveBeenCalled()
  })

  it('distinguishes a display failure from a worker that is not ready', async () => {
    const device = mockDevice()
    device.showNotification.mockRejectedValueOnce(new DOMException('blocked', 'NotAllowedError'))
    await expect(showLocalTestNotification()).rejects.toThrow('browser blocked this notification')
  })
})

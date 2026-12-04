import { describe, expect, it } from 'vitest'
import { normalizePushSubscription, pushSetupDiagnostic } from './push'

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

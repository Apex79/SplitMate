import { isPermittedPushEndpoint } from './endpoint.ts'

Deno.test('only canonical allowlisted HTTPS push-provider paths may receive outbound push', () => {
  for (const allowed of [
    'https://fcm.googleapis.com/fcm/send/valid:test-token_1',
    'https://fcm.googleapis.com/wp/valid:test-token_1',
    'https://jmt17.google.com/fcm/send/valid:test-token_1',
    'https://updates.push.services.mozilla.com/wpush/v2/fake-token',
    'https://web.push.apple.com/example-test-token',
  ]) {
    if (!isPermittedPushEndpoint(allowed)) throw new Error('A supported push route was rejected')
  }
  for (const blocked of [
    'http://fcm.googleapis.com/fcm/send/fake-token',
    'http://jmt17.google.com/fcm/send/fake-token',
    'https://jmt17.google.com/other/fake-token',
    'https://jmt17.google.com/fcm/send/../fake-token',
    'https://jmt17.google.com/fcm/send/fake-token?redirect=other',
    'https://jmt17.google.com.evil.example/fcm/send/fake-token',
    'https://jmt17.google.com@evil.example/fcm/send/fake-token',
    'https://fcm.googleapis.com.evil.example/fcm/send/fake-token',
    'https://fcm.googleapis.com@evil.example/fcm/send/fake-token',
    'https://example:secret@fcm.googleapis.com/fcm/send/fake-token',
    'https://fcm.googleapis.com:444/fcm/send/fake-token',
    'https://fcm.googleapis.com/fcm/send/../unrelated',
    'https://fcm.googleapis.com/fcm/send/fake-token?redirect=other',
    'https://fcm.googleapis.com/fcm/send/fake-token#fragment',
    'https://127.0.0.1/fcm/send/fake-token',
    'https://[::1]/fcm/send/fake-token',
  ]) {
    if (isPermittedPushEndpoint(blocked)) throw new Error('An unsafe push route was accepted')
  }
})

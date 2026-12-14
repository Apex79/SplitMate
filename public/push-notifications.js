/* Service-worker companion loaded by the generated Workbox entry. */
// Embed the existing red PNG so the large icon does not need a background network fetch.
const notificationIcon =
  'data:image/png;base64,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'

const reminder = {
  body: 'You have an unpaid share. Open SplitMate to review it.',
  icon: notificationIcon,
  badge: '/icon-192.png',
  tag: 'splitmate-unpaid-share',
  data: { type: 'splitmate-reminder' },
}

const validEntityId = (value) =>
  typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)

self.addEventListener('push', (event) => {
  let payload
  try {
    payload = event.data?.json()
  } catch {
    return
  }

  if (payload?.type === 'expense-created' && validEntityId(payload.expenseId)) {
    event.waitUntil(
      self.registration.showNotification('New expense in SplitMate', {
        body: 'An expense was added to your group. Open SplitMate to review it.',
        icon: notificationIcon,
        badge: '/icon-192.png',
        tag: `splitmate-expense-${payload.expenseId}`,
        data: { type: 'splitmate-new-expense', expenseId: payload.expenseId },
      }),
    )
  } else if (payload?.type === 'payment-submitted' && validEntityId(payload.paymentId)) {
    event.waitUntil(
      self.registration.showNotification('Payment needs your review', {
        body: 'Someone marked a payment as paid. Open SplitMate to review it.',
        icon: notificationIcon,
        badge: '/icon-192.png',
        tag: `splitmate-review-${payload.paymentId}`,
        data: { type: 'splitmate-payment-review', paymentId: payload.paymentId },
      }),
    )
  } else if (payload?.type === 'unpaid-share' || !event.data) {
    event.waitUntil(self.registration.showNotification('SplitMate reminder', reminder))
  }
})

self.addEventListener('notificationclick', (event) => {
  const kind = event.notification.data?.type
  if (
    ![
      'splitmate-reminder',
      'splitmate-new-expense',
      'splitmate-payment-review',
      'splitmate-demo-test',
      'splitmate-app-test',
    ].includes(kind)
  )
    return
  event.notification.close()
  const path =
    kind === 'splitmate-demo-test'
      ? '/demo/settings'
      : kind === 'splitmate-app-test'
        ? '/app/settings'
        : kind === 'splitmate-new-expense' && validEntityId(event.notification.data?.expenseId)
          ? `/app/expenses/${event.notification.data.expenseId}`
          : kind === 'splitmate-payment-review' && validEntityId(event.notification.data?.paymentId)
            ? `/app/payments/${event.notification.data.paymentId}`
            : '/app'
  const target = new URL(path, self.location.origin)
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const existing = windows.find((client) => new URL(client.url).href === target.href)
      if (existing) await existing.focus()
      else await self.clients.openWindow(target.href)
    })(),
  )
})

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'SPLITMATE_LOCAL_PUSH_TEST' || !event.ports[0] || !event.source?.url)
    return
  const source = new URL(event.source.url)
  const testRoute = source.pathname
  if (
    source.origin !== self.location.origin ||
    !['/demo/settings', '/app/settings'].includes(testRoute)
  )
    return
  const port = event.ports[0]
  event.waitUntil(
    self.registration
      .showNotification('SplitMate local test', {
        body: 'This device can display notifications. No remote push was sent.',
        icon: notificationIcon,
        tag: 'splitmate-local-test',
        data: {
          type: testRoute === '/demo/settings' ? 'splitmate-demo-test' : 'splitmate-app-test',
        },
      })
      .then(
        () => port.postMessage({ ok: true }),
        () => port.postMessage({ ok: false }),
      ),
  )
})

/* Service-worker companion loaded by the generated Workbox entry. */
const reminder = {
  body: 'You have an unpaid share. Open SplitMate to review it.',
  icon: '/icon-192.png',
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
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        tag: `splitmate-expense-${payload.expenseId}`,
        data: { type: 'splitmate-new-expense', expenseId: payload.expenseId },
      }),
    )
  } else if (payload?.type === 'payment-submitted' && validEntityId(payload.paymentId)) {
    event.waitUntil(
      self.registration.showNotification('Payment needs your review', {
        body: 'Someone marked a payment as paid. Open SplitMate to review it.',
        icon: '/icon-192.png',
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
        icon: '/icon-192.png',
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

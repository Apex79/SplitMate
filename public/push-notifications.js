/* Service-worker companion loaded by the generated Workbox entry. */
const reminder = {
  body: 'You have an unpaid share. Open SplitMate to review it.',
  icon: '/icon-192.png',
  badge: '/icon-192.png',
  tag: 'splitmate-unpaid-share',
  data: { type: 'splitmate-reminder' },
}

self.addEventListener('push', (event) => {
  // Do not show payload content or open its URLs. Never expose amounts or people.
  event.waitUntil(self.registration.showNotification('SplitMate reminder', reminder))
})

self.addEventListener('notificationclick', (event) => {
  const kind = event.notification.data?.type
  if (!['splitmate-reminder', 'splitmate-demo-test', 'splitmate-app-test'].includes(kind)) return
  event.notification.close()
  const path =
    kind === 'splitmate-demo-test'
      ? '/demo/settings'
      : kind === 'splitmate-app-test'
        ? '/app/settings'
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

export interface PushSubscriptionStore {
  save(subscription: PushSubscriptionJSON): Promise<void>
  remove(endpoint: string): Promise<void>
}

export async function requestPushPermission() {
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window))
    throw new Error('This browser does not support Web Push.')
  return Notification.requestPermission()
}

export async function removePushSubscription(store?: PushSubscriptionStore) {
  if (!('serviceWorker' in navigator)) return
  const worker = await navigator.serviceWorker.getRegistration()
  const subscription = await worker?.pushManager.getSubscription()
  if (!subscription) return
  await store?.remove(subscription.endpoint)
  await subscription.unsubscribe()
}

import { createClient } from 'npm:@supabase/supabase-js@2.119.2'
import webPush from 'npm:web-push@3.6.7'
import { isPermittedPushEndpoint } from './endpoint.ts'

const payload = JSON.stringify({ type: 'unpaid-share' })
const encoder = new TextEncoder()

async function equalSecret(left: string, right: string) {
  const [l, r] = await Promise.all(
    [left, right].map((value) => crypto.subtle.digest('SHA-256', encoder.encode(value))),
  )
  const a = new Uint8Array(l)
  const b = new Uint8Array(r)
  let difference = 0
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i]
  return difference === 0
}

type Claim = { id: string }
type Device = { endpoint: string; p256dh: string; auth_key: string; endpoint_hash: string }

Deno.serve(async (request: Request) => {
  const secret = Deno.env.get('SPLITMATE_SCHEDULER_SECRET')
  const authorization = request.headers.get('authorization') ?? ''
  if (
    request.method !== 'POST' ||
    !secret ||
    secret.length < 32 ||
    authorization.length > 512 ||
    !(await equalSecret(authorization, 'Bearer ' + secret))
  )
    return new Response('Not authorized', { status: 401 })

  const url = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const vapidPublic = Deno.env.get('SPLITMATE_VAPID_PUBLIC_KEY')
  const vapidPrivate = Deno.env.get('SPLITMATE_VAPID_PRIVATE_KEY')
  const subject = Deno.env.get('SPLITMATE_VAPID_SUBJECT')
  if (!url || !serviceKey || !vapidPublic || !vapidPrivate || !subject)
    return new Response('Reminder server not configured', { status: 503 })

  try {
    webPush.setVapidDetails(subject, vapidPublic, vapidPrivate)
  } catch {
    return new Response('Invalid VAPID settings', { status: 503 })
  }
  const database = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const claim = await database.rpc('splitmate_push_claim', { p_limit: 25 })
  if (claim.error) return new Response('Could not claim reminders', { status: 500 })

  const claims = (claim.data ?? []) as Claim[]
  const counts = { accepted: 0, skipped: 0, gone: 0, failed: 0, databaseErrors: 0 }
  async function send(id: string) {
    const started = await database.rpc('splitmate_push_start', { p_id: id })
    if (started.error) {
      counts.databaseErrors++
      return
    }
    const device = (started.data as Device[] | null)?.[0]
    if (!device) {
      counts.skipped++
      return
    }
    let outcome: 'accepted' | 'skipped' | 'gone' | 'failed' = 'skipped'
    if (isPermittedPushEndpoint(device.endpoint)) {
      try {
        await webPush.sendNotification(
          { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth_key } },
          payload,
          { TTL: 900, urgency: 'normal', timeout: 5000 },
        )
        outcome = 'accepted'
      } catch (error) {
        const code = error instanceof Error && 'statusCode' in error ? error.statusCode : undefined
        outcome = code === 404 || code === 410 ? 'gone' : 'failed'
      }
    }
    counts[outcome]++
    const finished = await database.rpc('splitmate_push_finish', {
      p_id: id,
      p_result: outcome,
      p_endpoint_hash: device.endpoint_hash,
    })
    if (finished.error) counts.databaseErrors++
  }
  // Limit concurrency and finish before Edge wall-clock limits; do not log endpoint URLs or crypto material.
  for (let i = 0; i < claims.length; i += 5) {
    await Promise.all(claims.slice(i, i + 5).map(({ id }) => send(id)))
  }
  return Response.json(
    { checked: claims.length, ...counts },
    { status: counts.databaseErrors ? 500 : 200 },
  )
})

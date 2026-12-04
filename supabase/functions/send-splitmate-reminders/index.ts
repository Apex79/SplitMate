import { createClient } from 'npm:@supabase/supabase-js@2.119.2'
import webPush from 'npm:web-push@3.6.7'
import { isPermittedPushEndpoint } from './endpoint.ts'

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
type ExpenseJob = Device & { id: string; expense_id: string }
type PaymentReviewJob = Device & { id: string; payment_id: string }
type Outcome = 'accepted' | 'skipped' | 'gone' | 'failed'

async function deliver(device: Device, payload: object): Promise<Outcome> {
  if (!isPermittedPushEndpoint(device.endpoint)) return 'skipped'
  try {
    await webPush.sendNotification(
      { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth_key } },
      JSON.stringify(payload),
      { TTL: 900, urgency: 'normal', timeout: 5000 },
    )
    return 'accepted'
  } catch (error) {
    const code = error instanceof Error && 'statusCode' in error ? error.statusCode : undefined
    return code === 404 || code === 410 ? 'gone' : 'failed'
  }
}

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
  let event: 'expense-created' | 'payment-submitted' | undefined
  try {
    const options = await request.json()
    if (options?.event === 'expense-created' || options?.event === 'payment-submitted')
      event = options.event
  } catch {
    // An empty request still runs the recurring scheduler jobs.
  }

  const counts = { accepted: 0, skipped: 0, gone: 0, failed: 0, databaseErrors: 0 }
  const jobs: Array<() => Promise<void>> = []
  const migrationAbsent = (code: string) => ['PGRST202', '42883'].includes(code)

  if (!event || event === 'payment-submitted') {
    const reviews = await database.rpc('splitmate_payment_review_push_claim', {
      p_limit: event ? 40 : 15,
    })
    if (reviews.error) {
      if (event || !migrationAbsent(reviews.error.code)) counts.databaseErrors++
    } else {
      for (const payment of (reviews.data ?? []) as PaymentReviewJob[]) {
        jobs.push(async () => {
          const outcome = await deliver(payment, {
            type: 'payment-submitted',
            paymentId: payment.payment_id,
          })
          counts[outcome]++
          const finished = await database.rpc('splitmate_payment_review_push_finish', {
            p_id: payment.id,
            p_result: outcome,
            p_endpoint_hash: payment.endpoint_hash,
          })
          if (finished.error) counts.databaseErrors++
        })
      }
    }
  }

  if (!event || event === 'expense-created') {
    const expenses = await database.rpc('splitmate_expense_push_claim', {
      p_limit: event ? 40 : 15,
    })
    if (expenses.error) {
      // Keep overdue reminders working when the worker is deployed before the new migrations.
      if (event || !migrationAbsent(expenses.error.code)) counts.databaseErrors++
    } else {
      for (const expense of (expenses.data ?? []) as ExpenseJob[]) {
        jobs.push(async () => {
          const outcome = await deliver(expense, {
            type: 'expense-created',
            expenseId: expense.expense_id,
          })
          counts[outcome]++
          const finished = await database.rpc('splitmate_expense_push_finish', {
            p_id: expense.id,
            p_result: outcome,
            p_endpoint_hash: expense.endpoint_hash,
          })
          if (finished.error) counts.databaseErrors++
        })
      }
    }
  }

  if (!event) {
    const claim = await database.rpc('splitmate_push_claim', { p_limit: 20 })
    if (claim.error) counts.databaseErrors++
    for (const { id } of (claim.data ?? []) as Claim[]) {
      jobs.push(async () => {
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
        const outcome = await deliver(device, { type: 'unpaid-share' })
        counts[outcome]++
        const finished = await database.rpc('splitmate_push_finish', {
          p_id: id,
          p_result: outcome,
          p_endpoint_hash: device.endpoint_hash,
        })
        if (finished.error) counts.databaseErrors++
      })
    }
  }

  // Bound concurrency and never log endpoint URLs, users or cryptographic material.
  for (let i = 0; i < jobs.length; i += 8) {
    await Promise.all(jobs.slice(i, i + 8).map((run) => run()))
  }
  return Response.json(
    { checked: jobs.length, ...counts },
    { status: counts.databaseErrors ? 500 : 200 },
  )
})

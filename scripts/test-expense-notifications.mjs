import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'

const root = new URL('../', import.meta.url)
const expenseId = 'f3411d17-8a01-434f-91b8-f31634ec8efc'
const expensePayload = { type: 'expense-created', expenseId }
const paymentId = 'f0d11499-bead-4455-9d67-695369b3f332'
const paymentPayload = { type: 'payment-submitted', paymentId }
const device = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/fake-test',
  p256dh: 'fake',
  auth_key: 'fake',
  endpoint_hash: 'mock',
}
const source = await readFile(new URL('public/push-notifications.js', root), 'utf8')
const events = new Map()
const shown = []
const opened = []
runInNewContext(source, {
  URL,
  self: {
    addEventListener: (event, handler) => events.set(event, handler),
    location: { origin: 'https://splitmate.example.test' },
    registration: { showNotification: async (...args) => shown.push(args) },
    clients: { matchAll: async () => [], openWindow: async (url) => opened.push(url) },
  },
})
async function fire(name, payload) {
  let work
  events.get(name)({ ...payload, waitUntil: (promise) => (work = promise) })
  await work
}
await fire('push', {
  data: { json: () => ({ ...expensePayload, name: 'private', url: 'https://other.test' }) },
})
const expectedIcon =
  'data:image/png;base64,' +
  (await readFile(new URL('public/icon-192.png', root))).toString('base64')
assert.equal(shown[0][1].icon, expectedIcon)
assert.equal(shown[0][1].badge, '/icon-192.png')
assert.equal(shown[0][0], 'New expense in SplitMate')
assert(!JSON.stringify(shown).includes('private'))
assert(!JSON.stringify(shown).includes('https://other.test'))
await fire('notificationclick', { notification: { data: shown[0][1].data, close() {} } })
assert.equal(opened[0], 'https://splitmate.example.test/app/expenses/' + expenseId)
await fire('push', {
  data: { json: () => ({ type: 'expense-created', expenseId: '//other.test' }) },
})
assert.equal(shown.length, 1)
await fire('push', { data: { json: () => ({ type: 'unpaid-share' }) } })
assert.equal(shown[1][0], 'SplitMate reminder')
await fire('push', {
  data: { json: () => ({ ...paymentPayload, amount: 25000, name: 'private' }) },
})
assert.equal(shown[2][0], 'Payment needs your review')
assert.equal(shown[2][1].body, 'Someone marked a payment as paid. Open SplitMate to review it.')
assert(!JSON.stringify(shown[2]).includes('25000'))
assert(!JSON.stringify(shown[2]).includes('private'))
await fire('notificationclick', { notification: { data: shown[2][1].data, close() {} } })
assert.equal(opened[1], 'https://splitmate.example.test/app/payments/' + paymentId)
await fire('push', {
  data: { json: () => ({ type: 'payment-submitted', paymentId: 'https://other.test' }) },
})
assert.equal(shown.length, 3)

const edge = await readFile(
  new URL('supabase/functions/send-splitmate-reminders/index.ts', root),
  'utf8',
)
const { outputText } = ts.transpileModule(edge.replace(/^import .*\n/gm, ''), {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
})
const calls = []
const sent = []
const secret = 'fake-scheduler-secret-'.repeat(2)
let handler
let missingMigration = false
const rpc = async (name, args) => {
  calls.push([name, args])
  if (name === 'splitmate_payment_review_push_claim') {
    if (missingMigration) return { error: { code: 'PGRST202' } }
    return { data: [{ ...device, id: 'payment-job', payment_id: paymentId }] }
  }
  if (name === 'splitmate_expense_push_claim') {
    if (missingMigration) return { error: { code: 'PGRST202' } }
    return { data: [{ ...device, id: 'expense-job', expense_id: expenseId }] }
  }
  if (name === 'splitmate_push_claim') return { data: [{ id: 'reminder-job' }] }
  if (name === 'splitmate_push_start') return { data: [device] }
  return {}
}
runInNewContext(outputText, {
  TextEncoder,
  crypto,
  Response,
  Deno: {
    serve: (fn) => (handler = fn),
    env: { get: (key) => (key.endsWith('SCHEDULER_SECRET') ? secret : 'fake') },
  },
  createClient: () => ({ rpc }),
  webPush: {
    setVapidDetails() {},
    sendNotification: async (_, body) => sent.push(JSON.parse(body)),
  },
  isPermittedPushEndpoint: () => true,
})
const post = (data, bearer = secret) =>
  new Request('https://worker.example.test', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + bearer },
    body: JSON.stringify(data),
  })
assert.equal((await handler(post({}, 'invalid'))).status, 401)
assert.equal(calls.length, 0)
assert.equal((await handler(post({ event: 'expense-created' }))).status, 200)
assert.deepEqual(sent, [expensePayload])
assert(!calls.some(([name]) => name === 'splitmate_push_claim'))
assert(
  calls.some(
    ([name, args]) => name === 'splitmate_expense_push_finish' && args.p_result === 'accepted',
  ),
)
calls.length = 0
assert.equal((await handler(post({ event: 'payment-submitted' }))).status, 200)
assert.deepEqual(sent, [expensePayload, paymentPayload])
assert.deepEqual(
  calls.map(([name]) => name),
  ['splitmate_payment_review_push_claim', 'splitmate_payment_review_push_finish'],
)
assert.equal(calls[1][1].p_result, 'accepted')
assert.equal((await handler(post({}))).status, 200)
assert.deepEqual(sent.slice(2), [paymentPayload, expensePayload, { type: 'unpaid-share' }])
missingMigration = true
assert.equal((await handler(post({}))).status, 200, 'worker can roll out before the migration')
assert.deepEqual(sent.at(-1), { type: 'unpaid-share' })
assert.equal((await handler(post({ event: 'expense-created' }))).status, 500)
assert.equal((await handler(post({ event: 'payment-submitted' }))).status, 500)
console.log(
  'PASS: new-expense, payment review and overdue payloads, safe click links, and authorized worker dispatch.',
)

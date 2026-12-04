import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

if (!process.env.PGLITE_MODULE)
  throw new Error('Set PGLITE_MODULE to an installed PGlite dist/index.js')
const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE))
const db = new PGlite()
const uuid = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const [receiver, sender, peer, outsider, expenseId] = [1, 2, 3, 4, 5].map(uuid)
const [receiverPhone, receiverTablet, senderPhone, peerPhone, outsiderPhone] = [
  'receiver-phone',
  'receiver-tablet',
  'sender',
  'peer',
  'outsider',
].map((suffix) => 'https://fcm.googleapis.com/fcm/send/fake-' + suffix)

async function as(role, user = '') {
  await db.exec('reset role')
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user])
  if (role) await db.exec('set role ' + role)
}
const column = async (sql, params) => (await db.query(sql, params)).rows[0]?.value
const register = (endpoint) =>
  column('select public.splitmate_push_register($1,$2,$3) as value', [
    endpoint,
    'B' + 'A'.repeat(86),
    'A'.repeat(22),
  ])
const claim = async () =>
  (await db.query('select * from public.splitmate_payment_review_push_claim(30)')).rows
const json = (obj) => JSON.stringify(obj)
const workspace = () => column('select public.splitmate_workspace_read() as value')
const migration = (path) => new URL('../supabase/migrations/' + path, import.meta.url)
const rowsFor = (rows) => new Set(rows.map(({ endpoint }) => endpoint))

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key,email text,raw_user_meta_data jsonb not null default '{}');
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create schema vault;
    create table vault.decrypted_secrets (name text primary key,decrypted_secret text not null);
    insert into vault.decrypted_secrets values
      ('splitmate_reminders_url','https://worker.example.test'),
      ('splitmate_scheduler_secret',repeat('x',32));
    create schema net;
    create table net.queued (id bigint generated always as identity, payload jsonb);
    create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds integer)
      returns bigint language sql as $$ insert into net.queued (payload) values (body) returning id $$;
  `)
  for (const id of [receiver, sender, peer, outsider])
    await db.query('insert into auth.users (id) values ($1)', [id])

  for (const file of [
    '20261204125824_splitmate_push_workspace.sql',
    '20261204125827_splitmate_push_delivery.sql',
    '20261204164433_splitmate_payment_review_push.sql',
  ])
    await db.exec(await readFile(migration(file), 'utf8'))

  await as('authenticated', receiver)
  assert.equal(await register(receiverPhone), true)
  assert.equal(await register(receiverTablet), true)
  const { id: groupId } = await column(
    "select public.splitmate_workspace_group('createGroup',null,$1::jsonb) as value",
    [json({ name: 'Fictional group' })],
  )
  const [{ code }] = (await workspace()).groups
  for (const [id, device] of [
    [sender, senderPhone],
    [peer, peerPhone],
    [outsider, outsiderPhone],
  ]) {
    await as('authenticated', id)
    assert.equal(await register(device), true)
    if (id !== outsider)
      await db.query("select public.splitmate_workspace_group('joinGroup',null,$1::jsonb)", [
        json({ code }),
      ])
  }
  await as('authenticated', receiver)
  await db.query('select public.splitmate_workspace_save_expense($1,$2::jsonb)', [
    expenseId,
    json({
      groupId,
      name: 'Sample receipt',
      date: '2026-12-04',
      category: 'Food',
      amount: 25000,
      method: 'custom',
      shares: { [receiver]: 0, [sender]: 25000, [peer]: 0 },
      upi: 'sample@bank',
    }),
  ])
  const [{ id: paymentId }] = (await workspace()).settlements
  const settle = (status) =>
    db.query('select public.splitmate_workspace_settlement($1,$2)', [paymentId, status])

  await as('anon')
  await assert.rejects(claim, /permission denied/)
  await as('authenticated', peer)
  await assert.rejects(() => settle('awaiting'), /Payment unavailable/)
  await as('authenticated', sender)
  await assert.rejects(claim, /permission denied/)
  await assert.rejects(
    () => db.query('select * from splitmate_private.payment_review_push_outbox'),
    /permission denied/,
  )
  await settle('awaiting')
  await assert.rejects(() => settle('awaiting'), /Only the sender/)
  await assert.rejects(() => settle('confirmed'), /Only the sender/)
  await as('service_role')
  const initial = await claim()
  assert.equal(initial.length, 2)
  assert.deepEqual(rowsFor(initial), new Set([receiverPhone, receiverTablet]))
  assert(initial.every((item) => item.payment_id === paymentId))
  assert.equal((await claim()).length, 0, 'repeat scheduler wake must not resend')
  for (const item of initial)
    await db.query("select public.splitmate_payment_review_push_finish($1,'accepted',$2)", [
      item.id,
      item.endpoint_hash,
    ])

  // An old unclaimed submission must not be sent after it is rejected and submitted again.
  await as('authenticated', receiver)
  await settle('rejected')
  await as('authenticated', sender)
  await settle('awaiting')
  await as('authenticated', receiver)
  await settle('rejected')
  await as('authenticated', sender)
  await settle('awaiting')
  await as('authenticated', receiver)
  await db.query('select public.splitmate_push_unregister($1)', [receiverTablet])
  await as('service_role')
  const latest = await claim()
  assert.equal(latest.length, 1)
  assert.equal(latest[0].endpoint, receiverPhone)
  assert.equal(latest[0].payment_id, paymentId)
  assert.equal((await claim()).length, 0)

  // A receiver may confirm before the worker wakes. It sends neither a review nor a confirmation.
  await as('authenticated', receiver)
  await settle('rejected')
  await as('authenticated', sender)
  await settle('awaiting')
  await as('authenticated', receiver)
  await settle('confirmed')
  await as('service_role')
  assert.equal((await claim()).length, 0)
  await as()
  const wakes = (
    await db.query("select payload from net.queued where payload->>'event'='payment-submitted'")
  ).rows
  assert.equal(
    wakes.length,
    4,
    'one wake per submission; none on rejection, confirmation or retries',
  )
  assert(
    wakes.every(({ payload }) => Object.keys(payload).length === 1),
    'no payment details in wake metadata',
  )
  console.log(
    'PASS: receiver devices only, stale and rejected submission suppression, opt-out and no confirmation push.',
  )
} finally {
  await db.close()
}

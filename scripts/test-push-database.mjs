// Isolated PostgreSQL-WASM authorization and dispatch tests. Never contacts Supabase.
// Install @electric-sql/pglite in a throwaway folder and set PGLITE_MODULE to its absolute dist/index.js.
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

if (!process.env.PGLITE_MODULE)
  throw new Error('Set PGLITE_MODULE to an installed PGlite dist/index.js')
const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE))
const db = new PGlite()
const payer = '00000000-0000-4000-8000-000000000001'
const debtor = '00000000-0000-4000-8000-000000000002'
const outsider = '00000000-0000-4000-8000-000000000003'
const endpoint = 'https://fcm.googleapis.com/fcm/send/splitmate-fake-test-1'
const makeId = (id) => `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`
const keyValues = ['B' + 'A'.repeat(86), 'A'.repeat(22)]

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key,email text,raw_user_meta_data jsonb not null default '{}');
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
  `)
  for (const id of [payer, debtor, outsider]) {
    await db.query('insert into auth.users(id,email) values($1,$2)', [id, id + '@example.test'])
  }
  const migrations = new URL('../supabase/migrations/', import.meta.url)
  for (const file of (await readdir(migrations)).sort()) {
    if (file.endsWith('.sql')) await db.exec(await readFile(new URL(file, migrations), 'utf8'))
  }

  async function as(role, identity) {
    await db.exec('reset role')
    if (identity) await db.query("select set_config('request.jwt.claim.sub',$1,false)", [identity])
    else await db.exec("select set_config('request.jwt.claim.sub','',false)")
    if (role) await db.exec('set role ' + role)
  }
  const column = async (query, params) => (await db.query(query, params)).rows[0]?.value
  const read = () => column('select public.splitmate_workspace_read() as value')
  const register = (url) =>
    column('select public.splitmate_push_register($1,$2,$3) as value', [url, ...keyValues])
  const registered = (url) => column('select public.splitmate_push_registered($1) as value', [url])
  const unregister = (url) => db.query('select public.splitmate_push_unregister($1)', [url])
  const settle = (share, status) =>
    db.query('select public.splitmate_workspace_settlement($1,$2)', [share, status])
  const claim = () => db.query('select * from public.splitmate_push_claim(30)')
  const start = (id) => db.query('select * from public.splitmate_push_start($1)', [id])

  await as('anon')
  await assert.rejects(() => read(), /permission denied/)
  await assert.rejects(() => register(endpoint), /permission denied/)
  await as('authenticated', payer)
  const group = await column(
    "select public.splitmate_workspace_group('createGroup',null,$1::jsonb) as value",
    [JSON.stringify({ name: 'Fictional testers' })],
  )
  const [{ code }] = (await read()).groups
  await as('authenticated', debtor)
  await db.query("select public.splitmate_workspace_group('joinGroup',null,$1::jsonb)", [
    JSON.stringify({ code }),
  ])
  for (const url of [
    'https://127.0.0.1/fcm/send/not-allowed',
    'https://fcm.googleapis.com.evil.test/fcm/send/not-allowed',
    'https://fcm.googleapis.com@evil.test/fcm/send/not-allowed',
    'https://fcm.googleapis.com/fcm/send/token?redirect=anything',
  ])
    await assert.rejects(() => register(url), /Unsupported Web Push/)
  assert.equal(await register(endpoint), true)
  assert.equal(await registered(endpoint), true)
  await assert.rejects(() => claim(), /permission denied/)
  await assert.rejects(
    () => db.query('select * from splitmate_private.push_devices'),
    /permission denied/,
  )
  await as('authenticated', outsider)
  assert.equal(await registered(endpoint), false)
  await assert.rejects(() => register(endpoint), /belongs to another/)
  await unregister(endpoint)
  await as('authenticated', debtor)
  assert.equal(await registered(endpoint), true)
  await as('authenticated', payer)
  async function expense(num) {
    return column('select public.splitmate_workspace_save_expense($1,$2::jsonb) as value', [
      makeId(num),
      JSON.stringify({
        groupId: group.id,
        name: 'Fictional meal ' + num,
        category: 'Food',
        date: '2026-12-04',
        amount: 10001,
        method: 'equal',
        shares: { [payer]: 1, [debtor]: 20000 },
        upi: 'sample@bank',
      }),
    ])
  }
  await expense(10)
  await expense(11)
  await expense(12)
  await expense(13)
  const workspace = await read()
  assert.equal(workspace.expenses.find((item) => item.id === makeId(10)).shares[debtor], 5000)
  const shares = Object.fromEntries(workspace.settlements.map((item) => [item.expenseId, item.id]))
  await db.query('select public.splitmate_workspace_cancel($1)', [makeId(13)])
  await assert.rejects(() => settle(shares[makeId(10)], 'confirmed'), /Only the sender/)
  await as('authenticated', outsider)
  assert.equal((await read()).groups.length, 0)
  assert.equal((await read()).expenses.length, 0)
  await assert.rejects(() => settle(shares[makeId(10)], 'awaiting'), /Payment unavailable/)
  await as('authenticated', debtor)
  await settle(shares[makeId(11)], 'awaiting')
  await settle(shares[makeId(12)], 'awaiting')
  await assert.rejects(() => settle(shares[makeId(12)], 'confirmed'), /Only the sender/)
  await as('authenticated', payer)
  await settle(shares[makeId(12)], 'confirmed')
  await as('service_role')
  assert.equal((await claim()).rows.length, 0, 'reminders before due time must not be claimed')
  await as()
  await db.exec("update splitmate_private.shares set due_at=now()-interval '1 minute'")
  await as('service_role')
  const first = (await claim()).rows
  assert.equal(first.length, 1, 'only pending/overdue, not cancelled, debtor opt-in')
  assert.equal(
    (await claim()).rows.length,
    0,
    'the next schedule must not enqueue the same device/share',
  )
  const started = (await start(first[0].id)).rows
  assert.equal(started[0].endpoint, endpoint)
  assert.equal((await start(first[0].id)).rows.length, 0, 'one network attempt per claim')
  await db.query("select public.splitmate_push_finish($1,'accepted',$2)", [
    first[0].id,
    started[0].endpoint_hash,
  ])

  await as('authenticated', payer)
  await expense(14)
  const justCreated = (await read()).settlements.find((item) => item.expenseId === makeId(14))
  await as()
  await db.exec("update splitmate_private.shares set due_at=now()-interval '1 minute'")
  await as('service_role')
  const raceClaim = (await claim()).rows
  assert.equal(raceClaim.length, 1)
  await as('authenticated', debtor)
  await settle(justCreated.id, 'awaiting')
  await as('service_role')
  assert.equal((await start(raceClaim[0].id)).rows.length, 0, 're-check state before sending')

  await as('authenticated', payer)
  await expense(15)
  await as()
  await db.exec("update splitmate_private.shares set due_at=now()-interval '1 minute'")
  await as('service_role')
  const optOutClaim = (await claim()).rows
  assert.equal(optOutClaim.length, 1)
  await as('authenticated', debtor)
  await unregister(endpoint)
  assert.equal(await registered(endpoint), false)
  await as('service_role')
  assert.equal((await start(optOutClaim[0].id)).rows.length, 0, 're-check opt-out after claim')
  assert.equal((await claim()).rows.length, 0, 'opted-out device is not eligible')
  console.log(
    'PASS: workspace isolation, payment roles, device ownership, push endpoint allowlist, time gating, state and opt-out rechecks, and duplicate suppression',
  )
} finally {
  await db.close()
}

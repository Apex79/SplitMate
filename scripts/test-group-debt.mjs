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
const unselected = '00000000-0000-4000-8000-000000000004'
const makeId = (id) => `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`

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
    create table vault.decrypted_secrets (name text primary key, decrypted_secret text not null);
    insert into vault.decrypted_secrets values
      ('splitmate_reminders_url','https://push.example.test'),
      ('splitmate_scheduler_secret',repeat('x',32));
    create schema storage;
    create table storage.buckets (id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects (bucket_id text,name text,owner_id text,primary key(bucket_id,name));
    alter table storage.objects enable row level security;
    grant usage on schema storage to anon,authenticated;
    grant select on storage.objects to anon,authenticated;
    grant insert,update,delete on storage.objects to authenticated;
    create schema net;
    create table net.queued (id bigint generated always as identity, payload jsonb);
    create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds integer)
      returns bigint language sql as $$ insert into net.queued (payload) values (body) returning id $$;
  `)
  for (const id of [payer, debtor, outsider, unselected]) {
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
  const settle = (share, status) =>
    db.query('select public.splitmate_workspace_settlement($1,$2)', [share, status])

  const A = payer,
    B = debtor,
    C = unselected
  for (const user of [A, B, C, outsider])
    await db.query(
      "update auth.users set raw_user_meta_data=jsonb_build_object('upi_id',$2::text) where id=$1",
      [user, 'user' + user.slice(-2) + '@example'],
    )
  await as('authenticated', A)
  const group = (
    await column("select public.splitmate_workspace_group('createGroup',null,$1::jsonb) as value", [
      JSON.stringify({ name: 'Circular test' }),
    ])
  ).id
  const code = (await read()).groups[0].code
  for (const user of [B, C]) {
    await as('authenticated', user)
    await db.query("select public.splitmate_workspace_group('joinGroup',null,$1::jsonb)", [
      JSON.stringify({ code }),
    ])
  }
  async function add(creator, participant, amount, id) {
    await as('authenticated', creator)
    await db.query('select public.splitmate_workspace_save_expense($1,$2::jsonb)', [
      id,
      JSON.stringify({
        groupId: group,
        name: 'Sample expense',
        category: 'Food',
        date: '2026-12-26',
        amount,
        method: 'custom',
        shares: { [participant]: amount },
        upi: 'recipient@example',
      }),
    ])
  }
  async function command(actor, action, data) {
    await as('authenticated', actor)
    return column('select public.splitmate_group_debt_command($1,$2,$3::jsonb) as value', [
      group,
      action,
      JSON.stringify(data),
    ])
  }
  async function plan(actor) {
    await as('authenticated', actor)
    return (await read()).debtPlans[group]
  }
  await add(B, A, 10000, makeId(11))
  await add(C, B, 20000, makeId(12))
  await add(A, C, 10000, makeId(13))
  await assert.rejects(() => command(B, 'setDebtMode', { enabled: true }), /Only the group admin/)
  await assert.rejects(
    () => command(outsider, 'setDebtMode', { enabled: true }),
    /Group unavailable/,
  )
  await command(A, 'setDebtMode', { enabled: true })
  const initial = await plan(A)
  assert.deepEqual(initial.net, { [A]: 0, [B]: -10000, [C]: 10000 })
  assert.deepEqual(initial.suggestions, [{ from: B, to: C, amount: 10000 }])
  await as('authenticated', outsider)
  assert.deepEqual((await read()).debtPlans, {})
  await as('authenticated', B)
  const legacy = (await read()).settlements.find((t) => t.from === B)
  await assert.rejects(() => settle(legacy.id, 'awaiting'), /simplified settlements/)
  await assert.rejects(
    () => db.query('select * from splitmate_private.group_transfers'),
    /permission denied/,
  )
  // An expense change invalidates even a plan that happens to have the same payment route.
  await add(C, B, 1000, makeId(14))
  await assert.rejects(
    () =>
      command(B, 'reserveGroupTransfer', {
        requestId: makeId(21),
        version: initial.version,
        to: C,
        amount: 10000,
      }),
    /plan changed/,
  )
  let current = await plan(B)
  assert.equal(current.suggestions[0].amount, 11000)
  await assert.rejects(
    () =>
      command(A, 'reserveGroupTransfer', {
        requestId: makeId(21),
        version: current.version,
        to: C,
        amount: 10000,
      }),
    /plan changed/,
  )
  const partial = { requestId: makeId(22), version: current.version, to: C, amount: 5000 }
  await command(B, 'reserveGroupTransfer', partial)
  await command(B, 'reserveGroupTransfer', partial)
  current = await plan(B)
  assert.equal(current.transfers.filter((t) => t.status === 'reserved').length, 1)
  assert.equal(current.transfers[0].upi, 'user04@example')
  assert.deepEqual(current.net, { [A]: 0, [B]: -11000, [C]: 11000 })
  assert.equal(current.suggestions.length, 0)
  assert.equal((await plan(A)).transfers[0].upi, null)
  await assert.rejects(
    () =>
      command(B, 'reserveGroupTransfer', {
        ...partial,
        requestId: makeId(23),
        version: current.version,
      }),
    /plan changed/,
  )
  await assert.rejects(
    () => command(B, 'updateGroupTransfer', { id: partial.requestId, status: 'confirmed' }),
    /Only the sender/,
  )
  await command(B, 'updateGroupTransfer', { id: partial.requestId, status: 'awaiting' })
  await assert.rejects(
    () => command(A, 'updateGroupTransfer', { id: partial.requestId, status: 'confirmed' }),
    /Transfer unavailable/,
  )
  await assert.rejects(
    () => command(B, 'updateGroupTransfer', { id: partial.requestId, status: 'cancelled' }),
    /Only the sender/,
  )
  assert.deepEqual((await plan(C)).net, { [A]: 0, [B]: -11000, [C]: 11000 })
  await command(C, 'updateGroupTransfer', { id: partial.requestId, status: 'confirmed' })
  await command(C, 'updateGroupTransfer', { id: partial.requestId, status: 'confirmed' })
  current = await plan(B)
  assert.deepEqual(current.net, { [A]: 0, [B]: -6000, [C]: 6000 })
  assert.deepEqual(current.suggestions, [{ from: B, to: C, amount: 6000 }])
  await assert.rejects(() => command(A, 'setDebtMode', { enabled: false }), /Cannot restore/)
  // Reject and then retry a fresh plan without double-counting.
  const rejected = { requestId: makeId(24), version: current.version, to: C, amount: 6000 }
  await command(B, 'reserveGroupTransfer', rejected)
  await command(B, 'updateGroupTransfer', { id: rejected.requestId, status: 'awaiting' })
  await command(C, 'updateGroupTransfer', { id: rejected.requestId, status: 'rejected' })
  current = await plan(B)
  assert.equal(current.net[B], -6000)
  const last = { requestId: makeId(25), version: current.version, to: C, amount: 6000 }
  await command(B, 'reserveGroupTransfer', last)
  await command(B, 'updateGroupTransfer', { id: last.requestId, status: 'awaiting' })
  await command(C, 'updateGroupTransfer', { id: last.requestId, status: 'confirmed' })
  current = await plan(A)
  assert.deepEqual(current.net, { [A]: 0, [B]: 0, [C]: 0 })
  assert.deepEqual(current.suggestions, [])
  await as('authenticated', A)
  const workspace = await read()
  assert.equal(workspace.expenses.length, 4)
  assert.ok(workspace.settlements.every((t) => t.status === 'pending'))
  console.log(
    'PASS: circular group plan, partial settlement, stale plan, authorization, idempotency, rejection, preserved original shares',
  )
} finally {
  await db.close()
}

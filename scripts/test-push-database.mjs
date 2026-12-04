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
const unselectedEndpoint = 'https://fcm.googleapis.com/fcm/send/splitmate-unselected-test'
const payerEndpoint = 'https://fcm.googleapis.com/fcm/send/splitmate-payer-test'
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
  const register = (url) =>
    column('select public.splitmate_push_register($1,$2,$3) as value', [url, ...keyValues])
  const registered = (url) => column('select public.splitmate_push_registered($1) as value', [url])
  const unregister = (url) => db.query('select public.splitmate_push_unregister($1)', [url])
  const settle = (share, status) =>
    db.query('select public.splitmate_workspace_settlement($1,$2)', [share, status])
  const claim = () => db.query('select * from public.splitmate_push_claim(30)')
  const claimExpense = () => db.query('select * from public.splitmate_expense_push_claim(25)')
  const start = (id) => db.query('select * from public.splitmate_push_start($1)', [id])

  await as('anon')
  await assert.rejects(() => read(), /permission denied/)
  await assert.rejects(() => register(endpoint), /permission denied/)
  await as('authenticated', payer)
  const group = await column(
    "select public.splitmate_workspace_group('createGroup',null,$1::jsonb) as value",
    [JSON.stringify({ name: 'Fictional testers' })],
  )
  assert.equal(await register(payerEndpoint), true)
  const [{ code }] = (await read()).groups
  await as('authenticated', unselected)
  await db.query("select public.splitmate_workspace_group('joinGroup',null,$1::jsonb)", [
    JSON.stringify({ code }),
  ])
  assert.equal(await register(unselectedEndpoint), true)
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
  const chromiumStaging = 'https://jmt17.google.com/fcm/send/splitmate-release-channel-test'
  assert.equal(await register(chromiumStaging), true)
  await unregister(chromiumStaging)
  for (const url of [
    'https://jmt17.google.com/other/splitmate-test',
    'https://jmt17.google.com/fcm/send/token?redirect=anything',
    'https://jmt17.google.com.evil.test/fcm/send/splitmate-test',
    'https://jmt17.google.com@evil.test/fcm/send/splitmate-test',
  ]) {
    await assert.rejects(() => register(url), /Unsupported Web Push/)
  }
  assert.equal(await register(endpoint), true)
  assert.equal(await registered(endpoint), true)
  await assert.rejects(() => claim(), /permission denied/)
  await assert.rejects(() => claimExpense(), /permission denied/)
  await assert.rejects(
    () => db.query('select * from splitmate_private.expense_push_outbox'),
    /permission denied/,
  )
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
  async function expense(num, overrides = {}) {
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
        ...overrides,
      }),
    ])
  }
  await expense(10)
  await expense(11)
  await expense(12)
  await expense(13)
  await expense(10)
  await expense(10, { id: makeId(10), name: 'Fictional edit' })
  await expense(16, { shares: { [payer]: 1 } })
  await assert.rejects(
    () => expense(17, { shares: { [payer]: 1, [outsider]: 1 } }),
    /Choose participants/,
  )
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
  const alerted = (await claimExpense()).rows
  assert.deepEqual(
    alerted.map((item) => item.expense_id).sort(),
    [10, 11, 12].map(makeId),
    'only new expenses, never edits, failed saves, self-only or cancelled expenses',
  )
  assert(
    alerted.every((item) => item.endpoint === endpoint),
    'only selected recipients are notified',
  )
  assert.equal((await claimExpense()).rows.length, 0, 'each device receives one claim per expense')
  for (const alert of alerted) {
    await db.query("select public.splitmate_expense_push_finish($1,'accepted',$2)", [
      alert.id,
      alert.endpoint_hash,
    ])
  }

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
  assert.equal(
    (await claimExpense()).rows.length,
    0,
    'opt-out also suppresses undelivered expense alerts',
  )
  await as('authenticated', payer)
  await expense(18, { method: 'custom', shares: { [payer]: 10001, [unselected]: 0 } })
  await as('service_role')
  const includedWithoutDebt = (await claimExpense()).rows
  assert.equal(includedWithoutDebt.length, 1)
  assert.equal(includedWithoutDebt[0].endpoint, unselectedEndpoint)
  await as()
  const wakeRequests = (
    await db.query("select payload from net.queued where payload->>'event'='expense-created'")
  ).rows
  assert.equal(
    wakeRequests.length,
    7,
    'only committed, opted-in expenses request an immediate wake',
  )
  assert(wakeRequests.every(({ payload }) => payload.event === 'expense-created'))
  const receiptExpense = makeId(20)
  const receiptPath = `${payer}/${receiptExpense}/${makeId(31)}.png`
  const replacedPath = `${payer}/${receiptExpense}/${makeId(32)}.jpg`
  const bucket = 'splitmate-expense-bills'
  const billVisibility = (path = receiptPath) =>
    column('select count(*)::int as value from storage.objects where name=$1', [path])
  const uploadBill = (path, owner) =>
    db.query('insert into storage.objects(bucket_id,name,owner_id) values($1,$2,$3)', [
      bucket,
      path,
      owner,
    ])
  const deleteBill = (path) => db.query('delete from storage.objects where name=$1', [path])
  const billInFeed = async () =>
    (await read()).expenses.find((item) => item.id === receiptExpense)?.bill

  assert.deepEqual(
    (
      await db.query(
        'select public, file_size_limit, allowed_mime_types from storage.buckets where id=$1',
        [bucket],
      )
    ).rows,
    [
      {
        public: false,
        file_size_limit: 6291456,
        allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp'],
      },
    ],
  )
  await as('authenticated', debtor)
  await assert.rejects(() => uploadBill(receiptPath, debtor), /row-level security/)
  await as('authenticated', payer)
  await assert.rejects(
    () => uploadBill(`${payer}/${receiptExpense}/${makeId(31)}.svg`, payer),
    /row-level security/,
  )
  await assert.rejects(() => expense(20, { bill: 'bill:v1:' + receiptPath }), /Upload the receipt/)
  await uploadBill(receiptPath, payer)
  assert.equal(await billVisibility(), 1, 'uploader can read their staged file')
  await as('authenticated', debtor)
  assert.equal(await billVisibility(), 0, 'participant cannot read a staged receipt')
  await as('authenticated', payer)
  await expense(20, { bill: 'bill:v1:' + receiptPath })
  assert.equal(await billInFeed(), 'bill:v1:' + receiptPath)
  assert.equal(
    (await deleteBill(receiptPath)).affectedRows,
    0,
    'cannot delete an attached receipt directly',
  )
  await as('authenticated', debtor)
  assert.equal(await billVisibility(), 1)
  assert.equal(await billInFeed(), 'bill:v1:' + receiptPath)
  assert.equal((await deleteBill(receiptPath)).affectedRows, 0)
  await as('authenticated', unselected)
  assert.equal(await billVisibility(), 0, 'knowing the path does not bypass participant selection')
  assert.equal(await billInFeed(), null, 'unselected group member receives no receipt reference')
  await as('authenticated', outsider)
  assert.equal(await billVisibility(), 0)
  assert.equal(await billInFeed(), undefined)
  await as('anon')
  assert.equal(await billVisibility(), 0)
  await as('authenticated', payer)
  await assert.rejects(
    () => expense(21, { bill: 'bill:v1:' + receiptPath }),
    /Invalid receipt attachment/,
  )
  await expense(20, { id: receiptExpense, name: 'Edited without touching the receipt' })
  assert.equal(await billInFeed(), 'bill:v1:' + receiptPath)
  await uploadBill(replacedPath, payer)
  const changedBill = await expense(20, { id: receiptExpense, bill: 'bill:v1:' + replacedPath })
  assert.equal(changedBill.previousBill, 'bill:v1:' + receiptPath)
  assert.equal((await deleteBill(receiptPath)).affectedRows, 1)
  await as('authenticated', debtor)
  assert.equal(await billVisibility(), 0)
  assert.equal(await billVisibility(replacedPath), 1)
  await as('authenticated', payer)
  await db.query('select public.splitmate_workspace_cancel($1)', [receiptExpense])
  await as('authenticated', debtor)
  assert.equal(
    await billVisibility(replacedPath),
    0,
    'cancellation revokes participant receipt access',
  )
  assert.equal(await billInFeed(), null)
  console.log(
    'PASS: storage is private; only uploader and selected current participants can read an active receipt.',
  )
  // The live inbox is derived from authorized expense and settlement events, not device opt-ins.
  const readInbox = () => column('select public.splitmate_inbox_read() as value')
  const inboxCount = (uid) =>
    column(
      'select count(*)::int as value from splitmate_private.notification_inbox where recipient_id=$1',
      [uid],
    )
  await as('anon')
  await assert.rejects(() => readInbox(), /permission denied/)
  await as('authenticated', payer)
  for (let num = 40; num < 50; num++) await expense(num)
  await as('authenticated', debtor)
  assert.equal(await registered(endpoint), false, 'device opt-in stays off')
  const newest = await readInbox()
  assert.equal(newest.length, 8)
  assert.deepEqual(
    newest.map((item) => item.path),
    [49, 48, 47, 46, 45, 44, 43, 42].map((num) => '/expenses/' + makeId(num)),
  )
  assert(newest.every((item) => !item.read && item.kind === 'Expenses'))
  await assert.rejects(() => inboxCount(debtor), /permission denied/)
  await db.query('select public.splitmate_inbox_mark_read($1)', [newest[0].id])
  assert.equal((await readInbox())[0].read, true)
  const debtorUnreadId = newest[1].id
  await as('authenticated', outsider)
  assert.deepEqual(await readInbox(), [])
  await db.query('select public.splitmate_inbox_mark_read($1)', [debtorUnreadId])
  await as('authenticated', debtor)
  assert.equal(
    (await readInbox())[1].read,
    false,
    'an unrelated account cannot mark another user’s alert',
  )
  await db.query('select public.splitmate_inbox_mark_read(null)')
  assert((await readInbox()).every((item) => item.read))
  const inboxReviewExpense = (await read()).settlements.find(
    (item) => item.expenseId === makeId(49),
  )
  await settle(inboxReviewExpense.id, 'awaiting')
  assert.equal((await readInbox()).filter((item) => item.kind === 'Payments').length, 0)
  await as('authenticated', payer)
  const reviewNotice = (await readInbox())[0]
  assert.equal(reviewNotice.title, 'Payment needs your review')
  assert.equal(reviewNotice.path, '/payments/' + inboxReviewExpense.id)
  assert.match(reviewNotice.detail, /marked ₹50\.00 as paid/)
  await settle(inboxReviewExpense.id, 'confirmed')
  const afterConfirmation = (await readInbox())[0]
  assert.equal(afterConfirmation.id, reviewNotice.id, 'confirmation does not add a second alert')
  assert.equal(afterConfirmation.title, 'Payment confirmed')
  await as('authenticated', debtor)
  assert.equal((await readInbox()).filter((item) => item.kind === 'Payments').length, 0)

  await as()
  assert.equal(await inboxCount(debtor), 8, 'database stores at most eight, not just the UI')
  await db.query(
    "update auth.users set raw_user_meta_data=jsonb_build_object('notifications',false) where id=$1",
    [debtor],
  )
  await as('authenticated', payer)
  await expense(50)
  await as('authenticated', debtor)
  assert.equal(
    (await readInbox()).some((item) => item.path.endsWith(makeId(50))),
    false,
  )
  await as()
  await db.query("update auth.users set raw_user_meta_data='{}' where id=$1", [debtor])
  await as('authenticated', payer)
  await expense(51)
  await as('authenticated', debtor)
  assert.equal((await readInbox())[0].path, '/expenses/' + makeId(51))
  await as()
  assert.equal(await inboxCount(debtor), 8)
  console.log(
    'PASS: private inbox, eight stored alerts, read permissions, preference, and receiver-only payment reviews.',
  )
  console.log(
    'PASS: workspace isolation, payment roles, device ownership, push endpoint allowlist, time gating, state and opt-out rechecks, and duplicate suppression; new-expense alerts fan out only to selected, opted-in recipients',
  )
} finally {
  await db.close()
}

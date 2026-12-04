// Browser integration against a production build with VITE_SUPABASE_URL=https://receipt.example.test.
// Supabase behavior is simulated; row authorization is covered separately by test-push-database.mjs.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const base = process.env.SPLITMATE_TEST_URL ?? 'http://127.0.0.1:4173'
const creator = '00000000-0000-4000-8000-000000000001'
const participant = '00000000-0000-4000-8000-000000000002'
const unselected = '00000000-0000-4000-8000-000000000003'
const group = '00000000-0000-4000-8000-000000000004'
const demoImage = fileURLToPath(new URL('../public/icon-192.png', import.meta.url))
const image = await readFile(demoImage)
const expiresAt = Math.floor(Date.now() / 1000) + 3600
const jwt = ['{"alg":"HS256"}', JSON.stringify({ exp: expiresAt }), 'test']
  .map((part) => Buffer.from(part).toString('base64url'))
  .join('.')
const people = [creator, participant, unselected].map((id, index) => ({
  id,
  name: ['Receipt creator', 'Receipt participant', 'Not selected'][index],
  email: 'test@example.test',
  upi: 'receipt@bank',
  reminders: true,
  notifications: true,
}))
const groups = [
  {
    id: group,
    name: 'Receipt test group',
    description: '',
    icon: 'home',
    adminId: creator,
    members: people.map(({ id }) => id),
    code: 'RECEIPTTEST',
  },
]
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium',
  headless: true,
})
let saved
let uploads = 0
const reads = new Map()
const inboxes = new Map()
try {
  const open = async (actor, onboarded = true) => {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      serviceWorkers: 'block',
    })
    page.setDefaultTimeout(8500)
    await page.addInitScript(
      ({ actor, jwt, expiresAt, onboarded }) => {
        localStorage.setItem(
          'sb-receipt-auth-token',
          JSON.stringify({
            access_token: jwt,
            refresh_token: 'test-only',
            expires_at: expiresAt,
            user: {
              id: actor,
              user_metadata: { onboarded },
              app_metadata: {},
              aud: 'authenticated',
              created_at: '2026-12-04T00:00:00Z',
            },
          }),
        )
      },
      { actor, jwt, expiresAt, onboarded },
    )
    const respond = (route, options) =>
      route.fulfill({
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': '*',
          'access-control-allow-methods': '*',
        },
        ...options,
      })
    await page.route('https://receipt.example.test/**', async (route) => {
      const path = new URL(route.request().url()).pathname
      const method = route.request().method()
      if (method === 'OPTIONS') return respond(route, { status: 204 })
      if (path.endsWith('/splitmate_inbox_read'))
        return respond(route, { json: inboxes.get(actor) ?? [] })
      if (path.endsWith('/splitmate_inbox_mark_read')) {
        const { p_id } = route.request().postDataJSON()
        const entries = inboxes.get(actor) ?? []
        for (const item of entries) if (p_id === null || p_id === item.id) item.read = true
        return respond(route, { json: null })
      }
      if (path.endsWith('/splitmate_workspace_read')) {
        return respond(route, {
          json: {
            profile: people.find((p) => p.id === actor),
            people: people.filter((p) => p.id !== actor),
            groups,
            expenses: saved ? [{ ...saved, bill: actor === unselected ? null : saved.bill }] : [],
            settlements: [],
            activity: [],
            notifications: [],
          },
        })
      }
      if (path.endsWith('/splitmate_workspace_save_expense')) {
        const { p_request, p_data } = route.request().postDataJSON()
        assert.equal(actor, creator)
        assert.match(p_data.bill, /^bill:v1:[a-f0-9/-]+\.png$/)
        assert.equal(p_data.bill.split('/')[1], p_request)
        saved = { ...p_data, id: p_request, payerId: creator }
        inboxes.set(participant, [
          {
            id: '00000000-0000-4000-8000-000000000007',
            kind: 'Expenses',
            title: 'New expense',
            detail: p_data.name + ' · Receipt test group',
            at: new Date().toISOString(),
            read: false,
            path: '/expenses/' + p_request,
          },
        ])

        return respond(route, { json: { id: p_request } })
      }
      if (path.includes('/storage/v1/object/') && method === 'POST') {
        assert.equal(actor, creator)
        assert(path.includes('/splitmate-expense-bills/' + creator + '/'))
        assert(route.request().postDataBuffer().includes(image.subarray(0, 20)))
        uploads++
        return respond(route, { json: { Key: path } })
      }
      if (path.includes('/storage/v1/object/') && method === 'GET') {
        reads.set(actor, (reads.get(actor) ?? 0) + 1)
        assert(actor === creator || actor === participant)
        return respond(route, { body: image, contentType: 'image/png' })
      }
      if (path.startsWith('/auth/v1/'))
        return respond(route, { json: { id: actor, user_metadata: { onboarded: true } } })
      return respond(route, { status: 404, json: { message: 'Not mocked: ' + path } })
    })
    return page
  }
  const anonymous = await browser.newPage({ serviceWorkers: 'block' })
  await anonymous.goto(base)
  await anonymous.getByRole('heading', { name: 'Split expenses. Not friendships.' }).waitFor()
  const newUser = await open(creator, false)
  await newUser.goto(base)
  await newUser.waitForURL((url) => url.pathname === '/onboarding')
  const writer = await open(creator)
  await writer.goto(base)
  await writer.getByRole('heading', { name: 'Overview', exact: true }).waitFor()
  assert.equal(new URL(writer.url()).pathname, '/app')
  await writer.goto(base + '/privacy')
  await writer.getByRole('heading', { name: 'Privacy Policy', exact: true }).waitFor()
  await writer.goto(base + '/app/expenses/new')
  await writer.getByLabel('Total amount (₹)', { exact: true }).fill('250.00')
  await writer.getByLabel('Description', { exact: true }).fill('Test lunch receipt')
  await writer.getByRole('checkbox', { name: 'Not selected', exact: true }).uncheck()
  await writer.getByLabel('Attach bill image', { exact: true }).setInputFiles(demoImage)
  await writer.getByAltText('Bill image preview').waitFor()
  assert.equal(uploads, 0, 'preview is local before review is confirmed')
  assert.equal(await writer.locator('option[value="qr"]').count(), 0)
  await writer.getByRole('button', { name: 'Review expense', exact: true }).click()
  await writer.getByRole('dialog').getByAltText('Original expense bill').waitFor()
  await writer.getByRole('button', { name: 'Confirm expense', exact: true }).click()
  await writer.getByRole('heading', { name: 'Test lunch receipt' }).waitFor()
  await writer.getByAltText('Original expense bill').waitFor()
  assert.equal(uploads, 1)
  assert.equal(reads.get(creator), 1)

  const chosen = await open(participant)
  await chosen.goto(base + '/app/expenses/' + saved.id)
  await chosen.getByAltText('Original expense bill').waitFor()
  assert.equal(reads.get(participant), 1)
  const other = await open(unselected)
  await other.goto(base + '/app/expenses/' + saved.id)
  await other.getByRole('heading', { name: 'Test lunch receipt' }).waitFor()
  assert.equal(await other.getByAltText('Original expense bill').count(), 0)
  assert.equal(reads.has(unselected), false)

  await chosen.goto(base + '/app/notifications')
  await chosen.getByRole('heading', { name: 'Notifications', exact: true }).waitFor()
  await chosen.getByRole('link', { name: 'Notifications, 1 unread', exact: true }).waitFor()
  const markResponse = chosen.waitForResponse((response) =>
    response.url().endsWith('/splitmate_inbox_mark_read'),
  )
  await chosen.getByRole('link', { name: /New expense.*Test lunch receipt/ }).click()
  assert((await markResponse).ok())
  await chosen.getByRole('heading', { name: 'Test lunch receipt' }).waitFor()
  assert.equal((inboxes.get(participant) ?? [])[0].read, true)
  await chosen.getByRole('link', { name: 'Notifications', exact: true }).first().click()
  await chosen.getByRole('heading', { name: 'Notifications', exact: true }).waitFor()
  assert.equal(await chosen.getByRole('button', { name: 'Mark all as read' }).isDisabled(), true)
  await other.goto(base + '/app/notifications')
  await other.getByRole('heading', { name: 'You’re all caught up', exact: true }).waitFor()
  console.log(
    'PASS: live inbox appears only for the recipient, links to the expense, and marks read.',
  )
  console.log(
    'PASS: live receipt preview, upload, confirm, read by selected participant, and no read by other members.',
  )
} finally {
  await browser.close()
}

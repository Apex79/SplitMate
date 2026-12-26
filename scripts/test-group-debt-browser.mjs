import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const base = process.env.SPLITMATE_TEST_URL ?? 'http://127.0.0.1:4173'
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium',
  headless: true,
})
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(20_000)
  await page.addInitScript(() => {
    if (localStorage.getItem('splitmate-demo-v1')) return
    const debts = [
      { id: 'e1', payerId: 'riya', debtorId: 'alex', amount: 20000 },
      { id: 'e2', payerId: 'dev', debtorId: 'riya', amount: 10000 },
      { id: 'e3', payerId: 'alex', debtorId: 'dev', amount: 10000 },
    ]
    localStorage.setItem(
      'splitmate-demo-v1',
      JSON.stringify({
        profile: {
          id: 'alex',
          name: 'Alex Morgan',
          email: 'alex@example.test',
          upi: 'alex@example',
          notifications: true,
          reminders: true,
        },
        people: [
          { id: 'riya', name: 'Riya', upi: 'riya@example' },
          { id: 'dev', name: 'Dev', upi: 'dev@example' },
        ],
        groups: [
          {
            id: 'circle',
            name: 'Circle',
            description: 'Fictional test group',
            icon: 'home',
            members: ['alex', 'riya', 'dev'],
            adminId: 'alex',
            code: 'CIRCLE',
          },
        ],
        expenses: debts.map((d) => ({
          id: d.id,
          groupId: 'circle',
          payerId: d.payerId,
          name: 'Fictional ' + d.id,
          category: 'Food',
          date: '2026-12-26',
          amount: d.amount,
          method: 'custom',
          shares: { [d.debtorId]: d.amount },
          upi: d.payerId + '@example',
        })),
        settlements: debts.map((d) => ({
          id: 's' + d.id,
          expenseId: d.id,
          from: d.debtorId,
          to: d.payerId,
          amount: d.amount,
          status: 'pending',
        })),
        activity: [],
        notifications: [],
      }),
    )
  })
  await page.goto(base + '/demo/groups/circle?view=balances')
  await page.getByRole('heading', { name: 'Simplify debts', exact: true }).waitFor()
  await page.getByRole('button', { name: 'Enable', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click()
  await page.getByText('Group settlement mode is active.', { exact: false }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Prepare payment' }).count(), 1)
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    false,
  )
  await page.getByRole('button', { name: 'Prepare payment' }).click()
  await page.getByLabel('Amount to pay (₹)').fill('50')
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click()
  await page.getByRole('heading', { name: 'Payment in progress' }).waitFor()
  await page.getByText('riya@example', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Mark payment as submitted' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click()
  await page.getByText('Awaiting receiver confirmation.', { exact: false }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Prepare payment' }).count(), 0)
  await page.reload()
  await page.getByText('Awaiting receiver confirmation.', { exact: false }).waitFor()
  await page.goto(base + '/demo/payments/se1')
  await page.getByText('This expense is part of the original history', { exact: false }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Pay using UPI' }).count(), 0)
  console.log(
    'PASS: mobile group plan, partial reservation, submission persistence, legacy pay action disabled',
  )
} finally {
  await browser.close()
}

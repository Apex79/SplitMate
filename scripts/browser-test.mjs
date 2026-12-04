import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const base = process.env.SPLITMATE_TEST_URL ?? 'http://127.0.0.1:4173'
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium',
  headless: true,
})

try {
  const page = await browser.newPage({ reducedMotion: 'reduce', colorScheme: 'light' })
  page.setDefaultTimeout(10_000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))

  async function heading(title) {
    await page.getByRole('heading', { name: title, exact: true }).first().waitFor()
  }

  async function visit(path, title) {
    const response = await page.goto(base + path)
    assert(response?.ok(), `Expected a successful response for ${path}`)
    await heading(title)
  }

  async function noOverflow() {
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    )
    assert.equal(
      overflow,
      false,
      `Horizontal overflow at ${page.viewportSize()?.width} on ${page.url()}`,
    )
  }

  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await visit('/', 'Split expenses. Not friendships.')
    await noOverflow()
    await visit('/demo', 'Overview')
    await page.getByText('Overall net balance', { exact: true }).waitFor()
    await noOverflow()
    await visit('/demo/expenses/new', 'Add expense')
    await page.getByLabel('Total amount (₹)', { exact: true }).waitFor()
    await noOverflow()
  }
  console.log(
    'PASS responsive landing, overview, and expense editor at 360, 390, 768, 1024 and 1440 px',
  )

  await page.setViewportSize({ width: 390, height: 844 })
  await visit('/', 'Split expenses. Not friendships.')
  await page.getByRole('button', { name: 'Open navigation' }).click()
  await page
    .getByRole('navigation', { name: 'Mobile navigation' })
    .getByRole('link', { name: 'FAQ' })
    .click()
  await page.getByRole('button', { name: 'Does SplitMate handle or store money?' }).click()
  await page.getByText('It is not a payment gateway.', { exact: false }).waitFor()
  await page.getByRole('button', { name: 'Add one person' }).click()
  assert.equal(await page.getByLabel('Number of people').textContent(), '6')
  await page.getByRole('button', { name: 'Change theme. Current: system' }).click()
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'light')
  await page.getByRole('button', { name: 'Change theme. Current: light' }).click()
  await page.reload()
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
  console.log('PASS mobile navigation, FAQ, interactive splitter, and persisted light/dark themes')

  await visit('/app/expenses/new', 'Welcome back')
  assert.equal(new URL(page.url()).searchParams.get('next'), '/app/expenses/new')
  for (const [path, title] of [
    ['/register', 'Create your account'],
    ['/forgot-password', 'Reset your password'],
    ['/reset-password', 'Choose a new password'],
    ['/auth/callback', 'Authentication link'],
    ['/privacy', 'Privacy policy'],
    ['/terms', 'Terms of use'],
    ['/missing', 'Page not found'],
    ['/demo/profile', 'Profile'],
    ['/demo/settings', 'Settings'],
    ['/demo/notifications', 'Notifications'],
    ['/demo/activity', 'Activity'],
    ['/demo/groups/hostel/settings', 'Group settings'],
    ['/demo/invite/CAMPUS', 'Group invitation'],
  ])
    await visit(path, title)
  console.log('PASS access guard and public/demo page navigation')

  await page.getByLabel('Invitation code', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Join group', exact: true }).click()
  await heading('Campus Hangouts')
  await page.getByRole('button', { name: 'Members', exact: true }).click()
  await page.getByText('Alex Morgan (you)', { exact: true }).waitFor()

  await visit('/demo/groups', 'Groups')
  await page.getByRole('button', { name: 'Create group', exact: true }).click()
  const groupModal = page.getByRole('dialog', { name: 'Create a group' })
  await groupModal.getByLabel('Group name').fill('Weekend plans')
  await groupModal.getByRole('button', { name: 'Create group', exact: true }).click()
  await page.getByRole('dialog', { name: 'Invite to group' }).waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await heading('Weekend plans')
  console.log('PASS group creation, invitation link, and member list')

  await visit('/demo/expenses/new?group=hostel', 'Add expense')
  const review = page.getByRole('button', { name: 'Review expense', exact: true })
  await review.click()
  await page.getByText('Enter an expense description.', { exact: true }).waitFor()
  assert.equal(await page.getByRole('dialog').count(), 0)
  await page.getByLabel('Total amount (₹)', { exact: true }).fill('100.01')
  await page.getByLabel('Description', { exact: true }).fill('Browser test lunch')
  await page.getByRole('checkbox', { name: 'Alex Morgan (you)' }).uncheck()
  await page.getByRole('button', { name: 'Custom', exact: true }).click()
  await page.getByLabel('Share for Riya Sharma', { exact: true }).fill('1')
  await review.click()
  await page
    .getByText('The selected shares must add up exactly to the expense total.', { exact: true })
    .waitFor()
  await page.getByRole('button', { name: 'Equal', exact: true }).click()
  const image = fileURLToPath(new URL('../public/icon-192.png', import.meta.url))
  const bill = page.getByLabel('Attach bill image')
  await bill.setInputFiles({
    name: 'fake.png',
    mimeType: 'image/png',
    buffer: Buffer.from('not an image'),
  })
  await page.getByText('That file is not a supported image. Choose a JPEG, PNG or WebP.').waitFor()
  await bill.setInputFiles(image)
  await page.getByAltText('Bill image preview').waitFor()
  await page.getByRole('button', { name: 'Remove bill' }).click()
  await bill.setInputFiles(image)
  await page.getByAltText('Bill image preview').waitFor()
  await review.click()
  const expenseModal = page.getByRole('dialog', { name: 'Confirm expense' })
  await expenseModal.getByText('₹100.01', { exact: true }).first().waitFor()
  await expenseModal.getByAltText('Original expense bill').waitFor()
  await expenseModal.getByRole('button', { name: 'Confirm expense' }).evaluate((button) => {
    button.click()
    button.click()
  })
  await heading('Browser test lunch')
  await page.reload()
  await page.getByAltText('Original expense bill').waitFor()
  const expenseCount = await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem('splitmate-demo-v1')).expenses.filter(
        (item) => item.name === 'Browser test lunch',
      ).length,
  )
  assert.equal(expenseCount, 1)
  await page.getByRole('link', { name: 'Edit', exact: true }).click()
  await heading('Edit expense')
  await page.getByAltText('Bill image preview').waitFor()
  console.log(
    'PASS expense validation, creation, bill attachment validation, removal, reselection and reload',
  )

  await visit('/demo/payments/pay-groceries', 'Payment details')
  await page.getByRole('button', { name: 'Download QR' }).waitFor()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download QR' }).click(),
  ])
  assert.equal(download.suggestedFilename(), 'splitmate-payment-qr.svg')
  assert(await page.getByRole('button', { name: 'Pay using UPI' }).isDisabled())
  await page.getByLabel('Attach screenshot').setInputFiles(image)
  await page.getByAltText('Screenshot preview').waitFor()
  await page.getByRole('button', { name: 'Remove proof' }).click()
  await page.getByAltText('Screenshot preview').waitFor({ state: 'hidden' })
  await page.getByLabel('Attach screenshot').setInputFiles(image)
  await page.getByAltText('Screenshot preview').waitFor()
  await page.getByRole('button', { name: 'Mark payment as submitted' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Submit payment' }).click()
  await page.getByText('Awaiting confirmation', { exact: true }).waitFor()
  await page.getByAltText('Submitted payment screenshot').waitFor()
  await page.reload()
  await page.getByAltText('Submitted payment screenshot').waitFor()
  await visit('/demo/payments/pay-riya', 'Incoming payment')
  await page.getByRole('button', { name: 'Confirm payment', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm payment' }).click()
  await page.getByText('Confirmed', { exact: true }).waitFor()
  await visit('/demo/notifications', 'Notifications')
  await page.getByRole('button', { name: 'Mark all as read' }).click()
  await page.getByText('You’re all caught up.', { exact: true }).waitFor()
  console.log(
    'PASS QR download, proof attachment/removal, payment submission, confirmation, and notification read status',
  )

  const manifest = await (await page.request.get(base + '/manifest.webmanifest')).json()
  assert.equal(manifest.display, 'standalone')
  for (const icon of manifest.icons) assert((await page.request.get(base + icon.src)).ok())
  await page.evaluate(() =>
    Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Service worker not ready')), 5000),
      ),
    ]),
  )
  assert.deepEqual(errors, [])
  console.log('PASS install manifest, icons, and registered service worker')
} finally {
  await browser.close()
}

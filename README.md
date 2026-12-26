# SplitMate

**Split expenses. Not friendships.**

SplitMate is a mobile-first expense splitting app for roommates, students and friends. It tracks requests and manually confirmed settlements. Users send money through their own UPI app.

## Run locally

Use Node 24 (see `.nvmrc`) and npm.

```sh
npm ci
npm run dev
```

Open the Vite URL. The landing page has a standalone split calculator and a **Try the app demo** link. You can also open `/demo` directly.

The demo uses a fictional account and records changes in this browser. Use **CAMPUS** to join a sample group. Weekend groceries has an outgoing payment and Dinner at Social has an incoming submission to review. The sample UPI IDs and QR codes are illustrative. Attach an original bill when creating an expense, or a separate payment screenshot when submitting a settlement. Both survive a reload in this browser; attachment images are stored locally in IndexedDB, not uploaded or shared with another device. Clear site data to reset the demo. Use sample inputs only.

## Stack and layout

React, Vite, strict TypeScript, Tailwind CSS, self-hosted Inter, shadcn-style components built on Radix primitives, Lucide, Motion, React Router, React Hook Form, Zod, TanStack Query, Supabase JS, Sonner, qrcode.react and vite-plugin-pwa. ESLint and Prettier cover source conventions. Vitest and Playwright cover tests.

- `src/features/` contains the public site, authentication and workspace pages.
- `src/components/` contains shared controls, the responsive workspace shell and list rows.
- `src/lib/` contains auth, theme, Supabase setup, React Query integration and the service worker update prompt.
- `src/services/` contains the demo and authenticated workspace adapters, plus local attachment storage and Web Push device registration.
- `src/utils/` contains integer-paise calculations and UPI encoding.
- `scripts/browser-test.mjs` exercises the production build in Chromium.

## Configure Supabase Auth

1. Create or select a Supabase project. In **Connect** or **Project Settings → API Keys**, copy the project URL and **publishable** key. A legacy public `anon` key also works.
2. Copy `.env.example` to `.env.local`. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Restart Vite or rebuild after changes. Vite embeds these values in the browser bundle. Keep server credentials in Supabase or in the relevant server-side secret store.
3. In Supabase **Authentication → URL Configuration**, set **Site URL** to the deployed HTTPS origin. Add the callback paths for each trusted development and deployment origin to **Redirect URLs**. Because SplitMate attaches query parameters to the callback, add entries matching those parameters, for example `http://localhost:5173/auth/callback?**` and `https://your-domain.example/auth/callback?**`. Also allow the plain `/auth/callback` path for each origin. Use the same local hostname in your browser and allowlist.
4. Enable the **Email** provider and set the intended confirmation behavior. For the PKCE flow, use Supabase email templates whose links go through Supabase verification and honor the supplied redirect. Open verification and recovery emails in the browser that started the flow. For a public rollout, configure custom SMTP and verify actual email delivery.
5. Test registration, email verification, login, logout and recovery against that project. Production profile edits for display name and UPI ID currently use user-editable Auth metadata. It has no authority over group membership or financial records.

### Google OAuth

1. In Google Cloud, configure the OAuth consent screen. When the app is in testing, add the Google accounts you will use under **Test users**.
2. Create an OAuth client of type **Web application**. Enter your development and production app origins as authorized JavaScript origins. Enter the exact callback shown in the Supabase **Authentication → Sign In / Providers → Google** panel as the authorized redirect URI, usually `https://<project-ref>.supabase.co/auth/v1/callback`.
3. Enable Google in the Supabase provider panel and enter the Google OAuth client ID and secret there. Keep the secret out of Vite variables.
4. Check that the SplitMate app callback is allowed in Supabase URL Configuration. Test Google sign-in in a browser with a test account.

## Shared workspace and phone reminders

The no-auth demo is still local-only. **Show local test notification** in demo Settings exercises
the site's service worker, but does not subscribe the device or send a remote reminder.

The checked-in Supabase migrations implement a small authenticated shared workflow: create an invite-only
group, add an equal/custom expense with a receiving UPI ID, submit an unpaid share, and let only the
receiver confirm or reject it. This provides the authoritative unpaid-share source for remote reminders.
Live bill receipts use private storage. Payment proof images and custom QR uploads remain
demo-only. Live activity is not part of this integration.

The separate live in-app inbox keeps only the newest eight alerts per account and records read
status. Selected members see new-expense alerts; only the receiver sees a payment-review alert.
The inbox honors the in-app preference independently of device push permissions. It starts empty
instead of replaying past alerts.

### Configure Web Push on an isolated test project first

Only perform these setup steps against a project and HTTPS deployment you control and are authorized
to change. No remote delivery is enabled by an ordinary preview build.

1. Configure Supabase Auth and apply the migrations to a fresh test project (review them before
   using a live project). Check that PostgREST refreshes its public function schema.
2. Generate a Web Push VAPID key pair with the pinned `web-push` tool. Put **only the public key**
   in the site's `VITE_WEB_PUSH_PUBLIC_KEY` build variable, alongside the existing public Supabase
   configuration. Keep the VAPID private key and the service role key out of Vite, Git, and logs.
3. Set the Edge Function secrets `SPLITMATE_VAPID_PUBLIC_KEY`, `SPLITMATE_VAPID_PRIVATE_KEY`
   and `SPLITMATE_VAPID_SUBJECT` (a real contact URI such as `mailto:operator@example.org`).
   Set `SPLITMATE_SCHEDULER_SECRET` to a separate high-entropy secret of at least 32 characters.
   The worker uses the server-only Supabase URL and service-role key supplied by its runtime.
4. Deploy `send-splitmate-reminders` from the function folder with the provided `verify_jwt = false`
   setting so its private Scheduler bearer can reach the worker. The worker rejects missing,
   incorrect or unconfigured Scheduler authorization before it accesses the database. Do not use
   the public Supabase key as the Scheduler secret.
5. Enable `pg_cron` and `pg_net` on the staging database. In Supabase Vault store the exact
   deployed HTTPS worker URL as `splitmate_reminders_url`, and the same Scheduler secret as
   `splitmate_scheduler_secret`. Run `supabase/schedules/splitmate-reminders.sql` separately
   after these values exist; this registers the 15-minute schedule without exposing a secret in
   migration code. Disable the schedule with `select cron.unschedule('splitmate-payment-reminders');`.
6. On a supported testing phone, sign into an opted-in debtor test account and select **Enable
   automatic reminders** in Settings. On iPhone, add the HTTPS site to the Home Screen and open
   it from there before requesting permission. For Android, test a current Chrome version. Only
   test accounts and devices should be used in staging; the preview URL by itself cannot demonstrate
   a remote push.

Live receipt images: apply the private bill storage migration before deploying the web app.
The original bill can be a validated JPEG, PNG or WebP image up to 6 MB. The upload is scoped to
the expense creator; viewing an attached bill requires current group membership and selection
for that expense (or ownership of the expense). New and replacement files use distinct paths.
The app removes replaced receipts and attempts to clean up uploads after a confirmed failed save.
Never remove Storage files with direct SQL; use the Storage API. On staging, check with the
creator, a selected participant, and a non-selected member before releasing. Live payment proof
and custom receiving QR images are not enabled. The built-in UPI QR does not need an image upload.

New-expense alerts: after a live expense is created, the database queues one alert per opted-in
device for the selected participants other than the creator. Edits, duplicate saves and demo
expenses do not queue alerts. The server asks the worker to process the queue after commit, and the
existing 15-minute job is the fallback. The lock screen shows no names, amounts or group details.
Tap the alert to open the expense in the authenticated app. For a rollout on an existing project,
deploy the updated service worker and backwards-compatible Edge Function before applying the queue
migration. No existing expenses are backfilled.

Test with two separate accounts in a test group. Enable automatic reminders on the recipient's
phone, close SplitMate, and add a new expense that includes the recipient from the other account.
Check that the recipient sees one new-expense alert and an unselected account sees none.
Run `node scripts/test-expense-notifications.mjs` to exercise the worker routing and service worker
using simulated devices and requests. This does not prove a phone received a real push.

Payment review alerts: when a sender marks a payment as paid, only the receiver’s opted-in
devices receive a prompt to review it. Tapping opens the specific incoming payment; it does not
confirm it. The sender is not notified of the submission or the later confirmation. A new review
push may be sent if a rejected payment is submitted again. The lock-screen message does not
display payer names or amounts. Run `node scripts/test-payment-review-push.mjs` with the same
`PGLITE_MODULE` setup as the database tests to check recipient selection and deduplication.

Reminder behavior: once a share is overdue 24 hours from creation, the scheduler can make one
delivery attempt per opted-in device. Awaiting-confirmation, confirmed and cancelled shares are
excluded, and the status and opt-in are checked again immediately before delivery. A reminder
contains no amount, name, group, expense, UPI ID, link from the payload, or attachment. The next
scheduled run does not retry uncertain failures, to avoid duplicate alerts after a provider has
possibly accepted a request. Notifications can still be delayed or suppressed by a device/OS.
Signing out removes the current device's subscription. Turning off this device does not affect any
other device you opted in. An expired provider subscription must be enabled again after it is cleared.
Check server aggregate outputs for delivery acceptance; acceptance is not proof the phone displayed it.

To verify actual remote delivery, use a dummy group with separate test payer and debtor, advance one
test share's due time using admin SQL **only in staging** (or wait 24 hours), close pwa tabs, and
wait for the schedule. Also verify an opted-out test device, an awaiting payment, and a confirmed
payment remain silent. There is no automatic push to demo data.

For authorization and duplicate-delivery regression checks without a Supabase project, install
`@electric-sql/pglite` in a temporary directory, then run
`PGLITE_MODULE=/absolute/path/to/@electric-sql/pglite/dist/index.js node scripts/test-push-database.mjs`.
This uses isolated Postgres and mocked Supabase auth identities, and never sends a push.

## Checks and deployment

| Command                | Purpose                                              |
| ---------------------- | ---------------------------------------------------- |
| `npm run dev`          | Development server                                   |
| `npm run typecheck`    | TypeScript project checks                            |
| `npm run lint`         | ESLint                                               |
| `npm test`             | Utility, auth routing/form and demo settlement tests |
| `npm run build`        | TypeScript and production Vite/PWA build             |
| `npm run preview`      | Serve the built assets locally                       |
| `npm run test:browser` | Run Chromium checks against the preview              |
| `npm run format`       | Apply Prettier                                       |

Build and start the preview before running browser tests. The test defaults to `http://127.0.0.1:4173` and `/usr/bin/chromium`. Use `SPLITMATE_TEST_URL` and `CHROMIUM_PATH` to override them.

For Vercel, use the Vite preset, `npm run build` and `dist`. Set the two public Supabase variables for your target deployment, and configure callback URLs in Supabase. The SPA rewrite supports direct navigation. A production build registers a service worker for static assets and shows an update prompt. To install, use the browser menu’s Install or Add to Home Screen action. Private API responses and proof images are outside the service worker’s cache rules.

Set `VITE_GITHUB_URL` to a valid GitHub repository URL to expose the footer link.

## Group-wide simplified settlements

Enable **Simplify debts** in a group's Balances tab (admin only). The group
must first review any submitted expense-wise payments and coordinate any
unsubmitted external transfers. While enabled, original expense payment pages
become read-only: expenses are not rewritten by simplification.

The authoritative PostgreSQL RPC computes each member's signed balance from
unconfirmed original expense shares and receiver-confirmed group transfers,
using integer paise. A deterministic greedy matching produces at most n−1
transfers; it does not promise the exact mathematical minimum. Demo mode uses
the equivalent local TypeScript routine.

A sender reserves a current suggestion (or an amount up to that suggestion)
before the recipient's saved UPI ID and QR are shown. A financial-state digest
validates the reservation against the latest ledger, idempotent request IDs
prevent duplicate reservations, and only one transfer may be reserved or
awaiting confirmation per group. Only the receiver can confirm receipt. New
expenses are still allowed; the next plan is recomputed when the current
transfer is resolved. Do not cancel a reservation if money was sent, and
confirm only after checking the actual UPI account. No payment is processed
or verified by SplitMate. A group can return to original payment mode only
before any simplified transfer is confirmed; later, original shares remain
history to prevent duplicate payment. Expense records involving former members
are locked against edits that would recreate their obligations.

Legacy automatic expense-payment reminders are suppressed for simplified
groups. The authenticated workspace refreshes every 15 seconds while open.
Group-specific background push, live screenshot proof and refund/reversal
flows are not part of this change.

Before production deployment, review and apply the additive
`20261226125000_splitmate_group_debt.sql` migration on an isolated Supabase
test project first, then deploy the compatible frontend. Do not enable group
mode in an old frontend. Run the existing isolated PGlite database tests and
`PGLITE_MODULE=... node scripts/test-group-debt.mjs` for the added tests.

After building and starting the local preview, run
`node scripts/test-group-debt-browser.mjs` for the fictional mobile flow.

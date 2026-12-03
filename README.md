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

The demo uses a fictional account and records changes in this browser. Use **CAMPUS** to join a sample group. Weekend groceries has an outgoing payment and Dinner at Social has an incoming submission to review. The sample UPI IDs and QR codes are illustrative. Payment proof stays in memory until a page reload. Clear site data to reset the demo. Use sample inputs only.

## Stack and layout

React, Vite, strict TypeScript, Tailwind CSS, self-hosted Inter, shadcn-style components built on Radix primitives, Lucide, Motion, React Router, React Hook Form, Zod, TanStack Query, Supabase JS, Sonner, qrcode.react and vite-plugin-pwa. ESLint and Prettier cover source conventions. Vitest and Playwright cover tests.

- `src/features/` contains the public site, authentication and workspace pages.
- `src/components/` contains shared controls, the responsive workspace shell and list rows.
- `src/lib/` contains auth, theme, Supabase setup, React Query integration and the service worker update prompt.
- `src/services/` contains the workspace types, demo adapter, Supabase adapter placeholder, and storage and push interfaces.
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

## Approved backend work still needed

The signed-in routes and Auth SDK are wired. Shared expense data is unavailable until `src/services/supabase-workspace.ts` can bind to approved Supabase resources. It returns an explicit error in the meantime. The demo adapter is selected only under `/demo`.

- Approve tables and RLS for profiles, group membership and invitations, expenses, participants, settlements, activity and notifications. Generate database types from the approved schema.
- Define transactional, idempotent expense and settlement commands. Recalculate integer-paise shares server-side, reject unauthorized changes, and only reduce outstanding balances on recipient confirmation. Define invitation expiry, rotation and membership administration.
- Define authorized storage buckets and upload policies for avatars, group media, receiving QR images and payment proof. Serve proof using scoped or short-lived signed access.
- Enable required Supabase Realtime publications and add group- and user-scoped subscriptions through the workspace adapter. Background push additionally needs subscription storage, VAPID keys, Edge Functions, and service worker push handling.
- Review the development-preview terms and privacy content before opening registration to real users.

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

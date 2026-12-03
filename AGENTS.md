# SplitMate contributor guide

- Use Node 24 and `npm ci`. Run `npm run typecheck`, `npm run lint`, `npm test` and `npm run build` before handing off changes.
- Keep feature pages in `src/features`, reusable Radix-based controls in `src/components`, and backend access behind the adapters in `src/services`.
- Use strict TypeScript, React Hook Form and Zod for forms, and TanStack Query for server state. Invalidate affected queries after successful commands and render the refreshed state.
- Apply semantic variables in `src/styles.css`, Inter and tabular monetary figures. Keep light and dark modes, visible focus, labeled controls, reduced motion and small-screen navigation working. Include loading, empty and error states for data-driven screens.
- Represent all amounts as integer paise. Allocate equal-split remainders in stable participant ID order. A custom split needs a nonnegative integer share for each selected participant and a sum equal to the expense total. Only receiver-confirmed payments reduce balances.
- Use the Supabase SDK for authentication. Only public Supabase URL and publishable or legacy anon keys belong in Vite configuration. Never use editable Auth metadata to authorize transactions.
- Connect authenticated data only after table, RLS, Storage and RPC contracts are approved. Revalidate splits and settlement transitions in trusted transactions, enforce membership and role rules, and require idempotency on financial writes. Ask before deploying migrations.
- Keep demo records isolated under `/demo`. Genuine data queries must surface backend errors. Keep payment proof private and exclude private API data from the PWA cache. UPI intents open external payment apps. Only the recipient can confirm receipt.

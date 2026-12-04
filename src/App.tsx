import { Component, lazy, Suspense, useEffect, type ReactNode } from 'react'
import { BrowserRouter, Link, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { MotionConfig } from 'motion/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import { Brand, Button, Loading } from './components/ui'
import { Landing } from './features/landing'
import { AuthProvider, RequireAuth, useAuth } from './lib/auth'
import { ThemeProvider } from './lib/theme'
import { PwaUpdates } from './lib/pwa'

const AppLayout = lazy(() =>
  import('./components/layout').then((module) => ({ default: module.AppLayout })),
)
const AuthCallback = lazy(() =>
  import('./features/auth').then((module) => ({ default: module.AuthCallback })),
)
const AuthScreen = lazy(() =>
  import('./features/auth').then((module) => ({ default: module.AuthScreen })),
)
const Onboarding = lazy(() =>
  import('./features/auth').then((module) => ({ default: module.Onboarding })),
)
const Dashboard = lazy(() =>
  import('./features/dashboard').then((module) => ({ default: module.Dashboard })),
)
const GroupDetail = lazy(() =>
  import('./features/groups').then((module) => ({ default: module.GroupDetail })),
)
const Groups = lazy(() =>
  import('./features/groups').then((module) => ({ default: module.Groups })),
)
const Invitation = lazy(() =>
  import('./features/groups').then((module) => ({ default: module.Invitation })),
)
const ExpenseDetail = lazy(() =>
  import('./features/expenses').then((module) => ({ default: module.ExpenseDetail })),
)
const ExpenseEditor = lazy(() =>
  import('./features/expenses').then((module) => ({ default: module.ExpenseEditor })),
)
const PaymentDetail = lazy(() =>
  import('./features/payments').then((module) => ({ default: module.PaymentDetail })),
)
const Activity = lazy(() =>
  import('./features/feed').then((module) => ({ default: module.Activity })),
)
const Notifications = lazy(() =>
  import('./features/feed').then((module) => ({ default: module.Notifications })),
)
const Profile = lazy(() =>
  import('./features/account').then((module) => ({ default: module.Profile })),
)
const Settings = lazy(() =>
  import('./features/account').then((module) => ({ default: module.Settings })),
)

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 20_000 } } })

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <main className="panel fallback">
        <h1>Something went wrong</h1>
        <p className="muted">Reload to try again.</p>
        <Button onClick={() => window.location.reload()}>Reload SplitMate</Button>
      </main>
    ) : (
      this.props.children
    )
  }
}

function StartPage() {
  const { session, loading } = useAuth()
  if (loading) return <Loading />
  return session ? <Navigate to="/app" replace /> : <Landing />
}

function ScrollToTop() {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView()
    else window.scrollTo(0, 0)
  }, [pathname, hash])
  return <Outlet />
}

const supportUrl = 'https://github.com/Apex79/SplitMate'

function LegalPage({ privacy = false }: { privacy?: boolean }) {
  const title = privacy ? 'Privacy Policy' : 'Terms of Service'
  useEffect(() => {
    const previousTitle = document.title
    document.title = `${title} | SplitMate`
    return () => {
      document.title = previousTitle
    }
  }, [title])

  return (
    <div className="auth-shell">
      <header>
        <Brand />
        <Link to="/">Home</Link>
      </header>
      <main className="auth-main">
        <article className="panel form-panel narrow-panel">
          <h1>{title}</h1>
          <p className="muted">
            Last updated <time dateTime="2026-12-04">December 4, 2026</time>
          </p>
          {privacy ? (
            <>
              <h2>Account and Google sign-in</h2>
              <p>
                If you sign in with Google, Supabase Auth receives basic Google account information
                such as your account identifier, email address, name and profile picture, when
                available. SplitMate uses this information to sign you in, link your account and
                identify your profile. It does not request access to your Gmail, Drive, contacts or
                calendar. Google profile data is not sold or used for advertising.
              </p>
              <p>
                If you sign up with email, Supabase Auth processes your email address and manages
                your authentication credentials. Your browser stores sign-in session data so you can
                stay signed in.
              </p>

              <h2>Workspace and payment details</h2>
              <p>
                Supabase stores account and workspace data, including profiles, UPI IDs you provide,
                group membership, expense descriptions and amounts, and settlement records.
                SplitMate uses this information to calculate shares and track what has been paid.
                Relevant records and payment details are available to authorized participants.
                People who receive an invite link can use it to join the group while the link is
                valid.
              </p>
              <p>
                If you open a UPI app from SplitMate, the recipient details and amount are passed to
                that external app. SplitMate does not process the transfer or access your UPI PIN or
                bank credentials.
              </p>

              <h2>Demo data and notifications</h2>
              <p>
                The demo stores its records in your browser. Demo bill and payment images are saved
                locally in IndexedDB and are not uploaded or shared. Clearing site data removes
                local demo records. If you attach a bill to a live expense, Supabase stores it
                privately. The expense creator and selected participants can open it while the
                expense is active and they remain in the group. Payment proof images remain
                demo-only.
              </p>
              <p>
                If you enable reminders, SplitMate stores a browser push subscription in Supabase.
                The browser's push service uses it to deliver alerts for new expenses you are
                included in, requests to review incoming payments, and reminders for overdue shares.
                You can turn off push notifications in SplitMate or block them in your browser.
              </p>

              <p>
                The in-app inbox keeps up to eight recent alerts per account and tracks which ones
                you have read. It is separate from your device’s notification permission.
              </p>

              <h2>Service providers and your choices</h2>
              <p>
                Vercel hosts the website, Supabase provides authentication and storage for workspace
                records, and Google handles Google sign-in. These services process information as
                needed to provide those features. You can edit supported profile details in the app,
                clear local site data in your browser, or remove SplitMate's access from your Google
                Account. Disconnecting Google does not itself remove existing SplitMate data.
              </p>
            </>
          ) : (
            <>
              <h2>What SplitMate does</h2>
              <p>
                SplitMate helps groups record shared expenses, calculate each person's share and
                track settlements. It is not a bank, payment processor or financial adviser, and it
                does not hold, move or verify money. Payments take place outside SplitMate.
              </p>

              <h2>Record expenses and payments accurately</h2>
              <p>
                Check the recipient, UPI details and amount in your payment app before sending
                money. A member marking a share as paid is not proof that money arrived. Confirm
                receipt only after checking your payment account, and resolve split or payment
                disputes directly with the people involved.
              </p>

              <h2>Respect other group members</h2>
              <p>
                Only share invite links with intended members. Post only information you have
                permission to share. Do not upload bank credentials, UPI PINs or other sensitive
                information, impersonate another person, or use SplitMate to mislead or harass
                anyone.
              </p>

              <h2>Demo, reminders and availability</h2>
              <p>
                Use fictional data in the demo and never send money using its sample payment
                details. Reminders are optional and may be delayed or missed. Keep any records you
                cannot afford to lose outside SplitMate, and do not rely on reminders as your only
                record of an amount due.
              </p>
            </>
          )}
          <h2>Contact</h2>
          <p>
            Find the maintainer through{' '}
            <a href={supportUrl} className="underline">
              SplitMate on GitHub
            </a>
            .{' '}
            {privacy
              ? 'For access, correction or deletion requests, ask for a private way to follow up. Do not post personal or payment details in a public issue.'
              : 'For general questions, use the project repository. Do not include personal or payment details in a public issue.'}
          </p>
          <nav aria-label="Legal">
            <Link className="underline" to={privacy ? '/terms' : '/privacy'}>
              {privacy ? 'Terms of Service' : 'Privacy Policy'}
            </Link>
          </nav>
        </article>
      </main>
    </div>
  )
}

function NotFound() {
  const { pathname } = useLocation()
  const destination = pathname.startsWith('/demo/')
    ? '/demo'
    : pathname.startsWith('/app/')
      ? '/app'
      : '/'
  return (
    <main className="panel fallback">
      <h1>Page not found</h1>
      <p className="muted">The page may have moved or the link may be incomplete.</p>
      <Button asChild>
        <Link to={destination}>Back to home</Link>
      </Button>
    </main>
  )
}

function workspaceRoutes() {
  return (
    <>
      <Route index element={<Dashboard />} />
      <Route path="groups" element={<Groups />} />
      <Route path="groups/:groupId" element={<GroupDetail />} />
      <Route path="groups/:groupId/settings" element={<GroupDetail settings />} />
      <Route path="expenses/new" element={<ExpenseEditor />} />
      <Route path="expenses/:expenseId" element={<ExpenseDetail />} />
      <Route path="expenses/:expenseId/edit" element={<ExpenseEditor edit />} />
      <Route path="payments/:paymentId" element={<PaymentDetail />} />
      <Route path="invite/:code" element={<Invitation />} />
      <Route path="activity" element={<Activity />} />
      <Route path="notifications" element={<Notifications />} />
      <Route path="profile" element={<Profile />} />
      <Route path="settings" element={<Settings />} />
      <Route path="*" element={<NotFound />} />
    </>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <MotionConfig reducedMotion="user">
          <QueryClientProvider client={queryClient}>
            <AuthProvider>
              <BrowserRouter>
                <Suspense
                  fallback={
                    <main className="workspace-main">
                      <Loading />
                    </main>
                  }
                >
                  <Routes>
                    <Route element={<ScrollToTop />}>
                      <Route index element={<StartPage />} />
                      <Route path="login" element={<AuthScreen key="login" mode="login" />} />
                      <Route
                        path="register"
                        element={<AuthScreen key="register" mode="register" />}
                      />
                      <Route
                        path="forgot-password"
                        element={<AuthScreen key="forgot" mode="forgot" />}
                      />
                      <Route
                        path="reset-password"
                        element={<AuthScreen key="reset" mode="reset" />}
                      />
                      <Route path="auth/callback" element={<AuthCallback />} />
                      <Route path="privacy" element={<LegalPage privacy />} />
                      <Route path="terms" element={<LegalPage />} />
                      <Route element={<RequireAuth />}>
                        <Route path="onboarding" element={<Onboarding />} />
                        <Route path="invite/:code" element={<AppLayout />}>
                          <Route index element={<Invitation />} />
                        </Route>
                        <Route path="app" element={<AppLayout />}>
                          {workspaceRoutes()}
                        </Route>
                      </Route>
                      <Route path="demo" element={<AppLayout />}>
                        {workspaceRoutes()}
                      </Route>
                      <Route path="*" element={<NotFound />} />
                    </Route>
                  </Routes>
                </Suspense>
                <PwaUpdates />
                <Toaster position="top-right" richColors />
              </BrowserRouter>
            </AuthProvider>
          </QueryClientProvider>
        </MotionConfig>
      </ThemeProvider>
    </ErrorBoundary>
  )
}

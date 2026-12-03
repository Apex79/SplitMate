import { Component, lazy, Suspense, useEffect, type ReactNode } from 'react'
import { BrowserRouter, Link, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { MotionConfig } from 'motion/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import { Brand, Button, Loading } from './components/ui'
import { Landing } from './features/landing'
import { AuthProvider, RequireAuth } from './lib/auth'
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

function ScrollToTop() {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView()
    else window.scrollTo(0, 0)
  }, [pathname, hash])
  return <Outlet />
}

function LegalPage({ privacy = false }: { privacy?: boolean }) {
  return (
    <div className="auth-shell">
      <header>
        <Brand />
        <Link to="/">Home</Link>
      </header>
      <main className="auth-main">
        <article className="panel form-panel narrow-panel">
          <h1>{privacy ? 'Privacy policy' : 'Terms of use'}</h1>
          <p className="muted">Development preview</p>
          {privacy ? (
            <>
              <p>
                SplitMate uses Supabase Auth to process account information when an Auth project is
                configured. In demo mode, sample data and changes stay in this browser. Payment
                screenshots stay in tab memory and are cleared on reload.
              </p>
              <p>
                Opening a UPI app shares the recipient details and payable amount with that app.
                Shared expenses, storage and push notifications require separate backend integration
                and policies.
              </p>
            </>
          ) : (
            <>
              <p>
                SplitMate helps people record expenses and track manual settlements. You are
                responsible for checking the payment details and confirming only money you have
                received.
              </p>
              <p>
                Demo data is for evaluation. Do not send money using sample payment details or
                upload sensitive images to the demo.
              </p>
            </>
          )}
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
                      <Route index element={<Landing />} />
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

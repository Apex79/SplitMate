import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { Loading } from '../components/ui'
import { supabase } from './supabase'

const Context = createContext<{ session: Session | null; loading: boolean }>({
  session: null,
  loading: true,
})

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ session: Session | null; loading: boolean }>({
    session: null,
    loading: Boolean(supabase),
  })
  useEffect(() => {
    const subscription = supabase?.auth.onAuthStateChange((_event, session) =>
      setState({ session, loading: false }),
    )
    return () => subscription?.data.subscription.unsubscribe()
  }, [])
  return <Context.Provider value={state}>{children}</Context.Provider>
}

export function useAuth() {
  return useContext(Context)
}

export function safeReturn(value: string | null) {
  if (!value) return '/app'
  try {
    const target = new URL(value, window.location.origin)
    if (
      target.origin !== window.location.origin ||
      !/^\/(app(?:\/|$)|invite\/)/.test(target.pathname)
    )
      return '/app'
    return target.pathname + target.search + target.hash
  } catch {
    return '/app'
  }
}

export function RequireAuth() {
  const { session, loading } = useAuth()
  const location = useLocation()
  if (loading) return <Loading />
  if (!session)
    return (
      <Navigate
        replace
        to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`}
      />
    )
  const finished = session.user.user_metadata.onboarded
  if (!finished && location.pathname !== '/onboarding')
    return (
      <Navigate
        replace
        to={`/onboarding?next=${encodeURIComponent(location.pathname + location.search)}`}
      />
    )
  return <Outlet />
}

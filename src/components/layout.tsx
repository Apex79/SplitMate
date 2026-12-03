import { useLocation, Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  Bell,
  Clock3,
  House,
  LogOut,
  Plus,
  Settings,
  UserRound,
  Users,
} from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { toast } from 'sonner'
import { useQueryClient } from '@tanstack/react-query'
import { Avatar, Brand, Button } from './ui'
import { ThemeControl } from '../lib/theme'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { useBase, useWorkspace, useWorkspaceUpdates } from '../lib/workspace'

const navigation = [
  ['', 'Home', House],
  ['/groups', 'Groups', Users],
  ['/expenses/new', 'Add expense', Plus],
  ['/activity', 'Activity', Clock3],
  ['/profile', 'Profile', UserRound],
  ['/notifications', 'Notifications', Bell],
  ['/settings', 'Settings', Settings],
] as const

export function AppLayout() {
  const base = useBase()
  const demo = base === '/demo'
  const { session } = useAuth()
  const { data } = useWorkspace()
  const client = useQueryClient()
  const navigate = useNavigate()
  const location = useLocation()
  const reduced = useReducedMotion()
  useWorkspaceUpdates()
  const unread = data?.notifications.filter((item) => !item.read).length ?? 0
  const path = location.pathname.startsWith('/invite/')
    ? '/invite'
    : location.pathname.slice(base.length)
  const routeTitle =
    navigation.find(([href]) => href === path)?.[1] ??
    (path.includes('/payments/') ? 'Payments' : path.includes('/expenses/') ? 'Expenses' : 'Groups')
  const backTo = path.startsWith('/groups/')
    ? path.endsWith('/settings')
      ? location.pathname.replace(/\/settings$/, '')
      : `${base}/groups`
    : base
  const name = data?.profile.name ?? String(session?.user.user_metadata.full_name ?? 'Account')

  async function logout() {
    if (!supabase) return
    const { error } = await supabase.auth.signOut()
    if (error) toast.error(error.message)
    else {
      client.removeQueries({ queryKey: ['workspace-production'] })
      navigate('/', { replace: true })
    }
  }

  function navItem([href, label, Icon]: (typeof navigation)[number]) {
    return (
      <NavLink
        key={href}
        end={href === ''}
        to={base + href}
        className={href === '/expenses/new' ? 'nav-add' : ''}
        aria-label={label}
      >
        <span>
          <Icon size={19} />
        </span>
        <b>{label}</b>
      </NavLink>
    )
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Brand />
        <nav aria-label="Workspace">{navigation.map(navItem)}</nav>
        <div className="sidebar-end">
          <Link to={`${base}/profile`} className="sidebar-person">
            <Avatar name={name} src={data?.profile.avatar} />
            <span>
              {name}
              <small>{demo ? 'Demo workspace' : 'Personal workspace'}</small>
            </span>
          </Link>
          {!demo && (
            <Button variant="ghost" onClick={() => void logout()}>
              <LogOut size={17} /> Log out
            </Button>
          )}
        </div>
      </aside>
      <div className="app-main">
        <header className="app-header">
          <div>
            {path.split('/').length > 2 && (
              <Link className="icon-button" to={backTo} aria-label="Back">
                <ArrowLeft size={20} />
              </Link>
            )}
            <span>{routeTitle}</span>
          </div>
          <div>
            <ThemeControl compact />
            <Link
              className="icon-button header-bell"
              to={`${base}/notifications`}
              aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
            >
              <Bell size={20} />
              {unread > 0 && <span>{unread > 9 ? '9+' : unread}</span>}
            </Link>
            <Link to={`${base}/profile`} aria-label="Profile">
              <Avatar name={name} src={data?.profile.avatar} />
            </Link>
          </div>
        </header>
        <main className="workspace-main">
          {demo && (
            <div className="demo-banner">
              <span>
                <strong>Demo mode</strong> · Sample data and local changes only. No real payments.
              </span>
              <Link to="/">Exit demo</Link>
            </div>
          )}
          <motion.div
            key={location.pathname}
            initial={reduced ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16 }}
          >
            <Outlet />
          </motion.div>
        </main>
      </div>
      <nav className="bottom-nav" aria-label="Mobile workspace">
        {navigation.slice(0, 5).map(navItem)}
      </nav>
    </div>
  )
}

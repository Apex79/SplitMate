import { useState } from 'react'
import { Bell, Check, Clock3, Receipt, Users, Wallet } from 'lucide-react'
import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { Button, Empty, PageHead } from '../components/ui'
import { DateText } from '../components/workspace-ui'
import { useBase, useWorkspaceMutation, WorkspaceData } from '../lib/workspace'
import type { Activity as ActivityItem, Workspace } from '../services/workspace'

const filters = ['All activity', 'Expenses', 'Payments', 'Groups'] as const
const icons = { Expenses: Receipt, Payments: Wallet, Groups: Users }

function relative(value: string) {
  const minutes = Math.floor((Date.now() - new Date(value).getTime()) / 60_000)
  if (minutes <= 0) return 'Just now'
  const formatter = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
  if (minutes < 60) return formatter.format(-minutes, 'minute')
  if (minutes < 1440) return formatter.format(-Math.floor(minutes / 60), 'hour')
  return formatter.format(-Math.floor(minutes / 1440), 'day')
}

export function Activity() {
  return (
    <>
      <PageHead
        title="Activity"
        detail="See what changed across your groups, expenses, and payments."
      />
      <WorkspaceData>{(state) => <ActivityFeed state={state} />}</WorkspaceData>
    </>
  )
}

function ActivityFeed({ state }: { state: Workspace }) {
  const base = useBase()
  const [filter, setFilter] = useState<(typeof filters)[number]>('All activity')
  const events = state.activity
    .filter((item) => filter === 'All activity' || item.kind === filter)
    .sort((a, b) => b.at.localeCompare(a.at))
  const byDate = new Map<string, ActivityItem[]>()
  const dateKey = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  for (const event of events) {
    const day = dateKey.format(new Date(event.at))
    const items = byDate.get(day) ?? []
    items.push(event)
    byDate.set(day, items)
  }
  return (
    <>
      <div className="tabs" aria-label="Activity filters">
        {filters.map((item) => (
          <button key={item} aria-pressed={item === filter} onClick={() => setFilter(item)}>
            {item === 'Groups' ? 'Group activity' : item}
            {filter === item && (
              <motion.span className="tab-indicator" layoutId="activity-filter" />
            )}
          </button>
        ))}
      </div>
      {events.length ? (
        <div className="settings-stack">
          {Array.from(byDate, ([day, entries]) => (
            <section key={day}>
              <h2 className="date-heading">
                <Clock3 size={16} />
                <DateText value={entries[0].at} />
              </h2>
              <div className="panel list-panel">
                {entries.map((item) => {
                  const Icon = icons[item.kind]
                  return (
                    <motion.div key={item.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                      <Link className="list-row" to={base + item.path}>
                        <span className="tile">
                          <Icon size={18} />
                        </span>
                        <div className="row-main">
                          <strong>{item.title}</strong>
                          <span>{item.detail}</span>
                        </div>
                        <span className="muted">{relative(item.at)}</span>
                      </Link>
                    </motion.div>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <Empty
          title="No activity to show"
          detail="Your group and settlement events will appear here."
        />
      )}
    </>
  )
}

export function Notifications() {
  return <WorkspaceData>{(state) => <NotificationFeed state={state} />}</WorkspaceData>
}

function NotificationFeed({ state }: { state: Workspace }) {
  const base = useBase()
  const mutation = useWorkspaceMutation()
  const unread = state.notifications.filter((item) => !item.read).length
  return (
    <>
      <PageHead
        title="Notifications"
        detail={
          unread
            ? `${unread} unread ${unread === 1 ? 'notification' : 'notifications'}`
            : 'You’re all caught up.'
        }
      >
        <Button
          variant="outline"
          disabled={!unread || mutation.isPending}
          onClick={() => mutation.mutate({ type: 'readNotification' })}
        >
          <Check size={16} /> Mark all as read
        </Button>
      </PageHead>
      {state.notifications.length ? (
        <div className="panel list-panel">
          {[...state.notifications]
            .sort((a, b) => b.at.localeCompare(a.at))
            .map((item) => (
              <div className="list-row notific-row" key={item.id}>
                <Link
                  to={base + item.path}
                  onClick={() => {
                    if (!item.read) mutation.mutate({ type: 'readNotification', id: item.id })
                  }}
                >
                  <span className="tile">
                    <Bell size={18} />
                  </span>
                  <span className="row-main">
                    <strong>{item.title}</strong>
                    <span>
                      {item.detail} · {relative(item.at)}
                    </span>
                  </span>
                  {!item.read && (
                    <span className="unread-dot" title="Unread">
                      <span className="sr-only">Unread</span>
                    </span>
                  )}
                </Link>
                {!item.read && (
                  <Button
                    variant="ghost"
                    disabled={mutation.isPending}
                    onClick={() => mutation.mutate({ type: 'readNotification', id: item.id })}
                  >
                    Mark as read
                  </Button>
                )}
              </div>
            ))}
        </div>
      ) : (
        <Empty
          title="You’re all caught up"
          detail="Payment requests and group updates will appear here."
        />
      )}
    </>
  )
}

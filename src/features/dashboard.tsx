import { ArrowRight, ArrowDownLeft, ArrowUpRight, Link2, Plus, Users, Wallet } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button, Empty, PageHead } from '../components/ui'
import { DateText, GroupTile, PaymentRow } from '../components/workspace-ui'
import { useBase, WorkspaceData } from '../lib/workspace'
import { balances, type Workspace } from '../services/workspace'
import { currency } from '../utils/money'

export function Dashboard() {
  return (
    <>
      <PageHead
        title="Overview"
        detail="Track what you owe, what’s coming in, and what needs your attention."
      />
      <WorkspaceData>{(state) => <Overview state={state} />}</WorkspaceData>
    </>
  )
}

function Overview({ state }: { state: Workspace }) {
  const base = useBase()
  const totals = balances(state)
  const net = totals.receivable - totals.payable
  const outgoing = state.settlements.filter(
    (payment) => payment.from === state.profile.id && payment.status !== 'confirmed',
  )
  const incoming = state.settlements
    .filter((payment) => payment.to === state.profile.id && payment.status !== 'confirmed')
    .sort((a, b) => Number(b.status === 'awaiting') - Number(a.status === 'awaiting'))
  const groups = state.groups.filter((group) => group.members.includes(state.profile.id))
  return (
    <div className="dashboard-content">
      <div className="balance-grid">
        <div className="net-card">
          <span>
            <Wallet size={16} /> Overall net balance
          </span>
          <strong className={`money ${net < 0 ? 'net-negative' : ''}`}>
            {net > 0 && '+'}
            {currency(net)}
          </strong>
          <small>Outstanding receivables minus payables</small>
        </div>
        <div className="panel metric">
          <span>
            <ArrowDownLeft size={17} /> To receive
          </span>
          <strong className="positive money">{currency(totals.receivable)}</strong>
        </div>
        <div className="panel metric">
          <span>
            <ArrowUpRight size={17} /> You owe
          </span>
          <strong className="negative money">{currency(totals.payable)}</strong>
        </div>
      </div>
      <div className="action-row quick-actions">
        <Button asChild>
          <Link to={`${base}/expenses/new`}>
            <Plus size={17} /> Add expense
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link to={`${base}/groups?action=create`}>
            <Users size={17} /> Create group
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link to={`${base}/groups?action=join`}>
            <Link2 size={17} /> Join group
          </Link>
        </Button>
      </div>
      <div className="dashboard-grid">
        <section>
          <h2>Pending payments</h2>
          {outgoing.length ? (
            <div className="panel list-panel">
              {outgoing.map((payment) => (
                <PaymentRow key={payment.id} state={state} payment={payment} />
              ))}
            </div>
          ) : (
            <Empty title="You’re all settled up" />
          )}
        </section>
        <section>
          <h2>Incoming payments</h2>
          {incoming.length ? (
            <div className="panel list-panel">
              {incoming.map((payment) => (
                <PaymentRow key={payment.id} state={state} payment={payment} />
              ))}
            </div>
          ) : (
            <Empty title="No incoming payments" />
          )}
        </section>
        <section>
          <div className="section-row">
            <h2>Your groups</h2>
            <Link to={`${base}/groups`}>
              View all <ArrowRight size={14} />
            </Link>
          </div>
          {groups.length ? (
            <div className="panel list-panel">
              {groups.slice(0, 4).map((group) => {
                const totals = balances(state, group.id)
                const net = totals.receivable - totals.payable
                return (
                  <Link className="list-row" to={`${base}/groups/${group.id}`} key={group.id}>
                    <GroupTile group={group} />
                    <div className="row-main">
                      <strong>{group.name}</strong>
                      <span>{group.members.length} members</span>
                    </div>
                    <strong className={net < 0 ? 'negative money' : 'positive money'}>
                      {currency(net)}
                    </strong>
                  </Link>
                )
              })}
            </div>
          ) : (
            <Empty
              title="No groups yet"
              detail="Create or join your first group."
              to={`${base}/groups`}
              action="Explore groups"
            />
          )}
        </section>
        <section>
          <div className="section-row">
            <h2>Recent activity</h2>
            <Link to={`${base}/activity`}>
              View all <ArrowRight size={14} />
            </Link>
          </div>
          {state.activity.length ? (
            <div className="panel list-panel">
              {state.activity.slice(0, 4).map((item) => (
                <Link className="list-row" key={item.id} to={base + item.path}>
                  <div className="row-main">
                    <strong>{item.title}</strong>
                    <span>{item.detail}</span>
                  </div>
                  <span className="muted">
                    <DateText value={item.at} />
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <Empty title="No recent activity" />
          )}
        </section>
      </div>
    </div>
  )
}

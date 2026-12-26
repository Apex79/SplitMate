import { ArrowRight, ArrowDownLeft, ArrowUpRight, Link2, Plus, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button, Empty, PageHead } from '../components/ui'
import { DateText, GroupTile, PaymentRow } from '../components/workspace-ui'
import { useBase, WorkspaceData } from '../lib/workspace'
import { balances, isSimplifiedExpense, type Workspace } from '../services/workspace'
import { currency } from '../utils/money'

export function Dashboard() {
  return (
    <>
      <PageHead title="Overview" detail="The quickest way to see what needs settling." />
      <WorkspaceData>{(state) => <Overview state={state} />}</WorkspaceData>
    </>
  )
}

function Overview({ state }: { state: Workspace }) {
  const base = useBase()
  const totals = balances(state)
  const net = totals.receivable - totals.payable
  const outgoing = state.settlements.filter(
    (payment) =>
      payment.from === state.profile.id &&
      payment.status !== 'confirmed' &&
      !isSimplifiedExpense(state, payment.expenseId),
  )
  const incoming = state.settlements
    .filter(
      (payment) =>
        payment.to === state.profile.id &&
        payment.status !== 'confirmed' &&
        !isSimplifiedExpense(state, payment.expenseId),
    )
    .sort((a, b) => Number(b.status === 'awaiting') - Number(a.status === 'awaiting'))
  const groups = state.groups.filter((group) => group.members.includes(state.profile.id))
  const simplified = groups.filter((group) => group.simplifyDebts)
  return (
    <div className="dashboard-content">
      <section className="account-balance" aria-label="Your balance">
        <div className="balance-feature">
          <span>
            <ArrowUpRight size={18} aria-hidden="true" /> You owe
          </span>
          <strong className="money">{currency(totals.payable)}</strong>
          <span>
            {simplified.length
              ? 'Includes simplified group balances'
              : outgoing.length === 1
                ? '1 open payment'
                : `${outgoing.length} open payments`}
          </span>
        </div>
        <dl className="balance-readouts">
          <div>
            <dt>
              <ArrowDownLeft size={16} aria-hidden="true" /> To receive
            </dt>
            <dd className="money">{currency(totals.receivable)}</dd>
          </div>
          <div>
            <dt>Overall net balance</dt>
            <dd className="money">
              {net > 0 && '+'}
              {currency(net)}
            </dd>
          </div>
        </dl>
      </section>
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
        <Button asChild variant="ghost">
          <Link to={`${base}/groups?action=join`}>
            <Link2 size={17} /> Join group
          </Link>
        </Button>
      </div>
      {simplified.length > 0 && (
        <section className="panel list-panel">
          <h2 className="list-title">Simplified group settlements</h2>
          {simplified.map((group) => {
            const net = state.debtPlans?.[group.id]?.net[state.profile.id] ?? 0
            return (
              <Link
                className="list-row"
                key={group.id}
                to={`${base}/groups/${group.id}?view=balances`}
              >
                <GroupTile group={group} />
                <div className="row-main">
                  <strong>{group.name}</strong>
                  <span>
                    {net < 0 ? 'You owe' : net > 0 ? 'To receive' : 'Net settled'} · View plan
                  </span>
                </div>
                <strong className="money">{currency(Math.abs(net))}</strong>
              </Link>
            )
          })}
        </section>
      )}
      <div className="dashboard-grid personal-ledger">
        <section>
          <h2>{simplified.length ? 'Expense-wise pending payments' : 'Pending payments'}</h2>
          {outgoing.length ? (
            <div className="panel list-panel">
              {outgoing.map((payment) => (
                <PaymentRow key={payment.id} state={state} payment={payment} />
              ))}
            </div>
          ) : (
            <Empty
              title={simplified.length ? 'No expense-wise payments' : 'You’re all settled up'}
            />
          )}
        </section>
        <section>
          <h2>{simplified.length ? 'Expense-wise incoming payments' : 'Incoming payments'}</h2>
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
                    <strong
                      className={
                        net < 0 ? 'negative money' : net > 0 ? 'positive money' : 'muted money'
                      }
                    >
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

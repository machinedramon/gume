import { assessAttention, interventionOption, isPlanStale, type Plan, type PlanStatus } from '@rw/domain';
import { Check, ClipboardList, OctagonX, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useMoment, useWorkbench } from '../../app/store';
import { formatDate } from '../../lib/format';
import { PLAN_STATUS_LABEL } from '../../lib/status';
import { Badge, Burst, Button, TextField } from '../../ui/atoms';
import { Callout, EmptyState, useToast } from '../../ui/molecules';
import styles from './owner.module.css';

function PlanCard({ plan }: { plan: Plan }) {
  const { state, dispatch } = useWorkbench();
  const moment = useMoment(plan.accountId);
  const notify = useToast();
  const [note, setNote] = useState(plan.ownerNote);
  const account = state.accounts.find((a) => a.id === plan.accountId);
  if (!account) return null;

  const update = (status: PlanStatus) => {
    dispatch({ type: 'ownerUpdate', accountId: plan.accountId, status, ownerNote: note });
    notify(`${account.name}: plan ${PLAN_STATUS_LABEL[status].toLowerCase()}`);
  };

  return (
    <li className={styles.card}>
      <div className={styles.cardTop}>
        <span className={styles.assignee}>Assigned to {plan.owner}</span>
        <span className={styles.spot}>
          <Badge tone={plan.status === 'done' ? 'brand' : plan.status === 'blocked' ? 'act' : 'neutral'}>
            {PLAN_STATUS_LABEL[plan.status]}
          </Badge>
          {moment?.kinds.includes('done') && <Burst kind="done" />}
        </span>
      </div>
      <p className={styles.what}>
        <Link to={`/accounts/${account.id}`} viewTransition>
          {account.name}
        </Link>
        {' · '}
        {plan.kind === 'intervention' ? interventionOption(plan.intervention).label : `Find out: ${plan.question}`}
      </p>
      <div className={styles.facts}>
        <span>
          Follow up by <strong>{formatDate(plan.followUpDate)}</strong>
        </span>
        <span>
          Renews <strong>{formatDate(account.renewalDate)}</strong>
        </span>
        {plan.note && (
          <span>
            Manager’s note: <strong>{plan.note}</strong>
          </span>
        )}
      </div>
      {isPlanStale(plan, assessAttention(account, state.sampleDay)) && (
        <Callout tone="warn" title="Check with the manager first">
          The evidence this plan was based on is no longer observed on the account.
        </Callout>
      )}
      <TextField
        label="What happened"
        optional
        value={note}
        onChange={(e) => setNote(e.target.value)}
        hint="Shown to the manager on the account, next to the plan."
      />
      <div className={styles.actions}>
        {plan.status === 'open' ? (
          <>
            <Button variant="primary" size="small" icon={<Check aria-hidden />} onClick={() => update('done')}>
              Mark as followed through
            </Button>
            <Button size="small" icon={<OctagonX aria-hidden />} onClick={() => update('blocked')}>
              Mark as blocked
            </Button>
          </>
        ) : (
          <Button size="small" icon={<Undo2 aria-hidden />} onClick={() => update('open')}>
            Reopen
          </Button>
        )}
      </div>
    </li>
  );
}

/** The second actor. There is no login: this page stands in for their view. */
export function OwnerPage() {
  const { state } = useWorkbench();
  const plans = Object.values(state.plans).sort((a, b) => a.followUpDate.localeCompare(b.followUpDate));

  return (
    <div className={styles.scroll}>
      <div className={styles.page}>
      <header>
        <h1 className={styles.title}>Account owner view</h1>
        <p className={styles.lede}>Plans the manager has saved, in order of follow-up date.</p>
      </header>
      <Callout tone="info" title="This view is a simulation">
        In a real product each account owner would sign in and see only their own plans. Here there is no login,
        so this one page plays every owner. Recording follow-through does not change an account’s signals or
        status: only a new reading does.
      </Callout>
      {plans.length === 0 ? (
        <EmptyState
          icon={<ClipboardList />}
          title="No plans to follow through yet"
          action={<Link to="/">Go to the manager queue</Link>}
        >
          When the manager saves a plan on an account, it appears here for its owner.
        </EmptyState>
      ) : (
        <ul style={{ display: 'grid', gap: 'var(--s4)' }}>
          {plans.map((plan) => (
            <PlanCard key={plan.id} plan={plan} />
          ))}
        </ul>
      )}
      </div>
    </div>
  );
}

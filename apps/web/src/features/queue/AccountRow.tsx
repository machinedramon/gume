import { daysBetween, THRESHOLDS } from '@rw/domain';
import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import { useMoment, useWorkbench, type Moment, type MomentKind } from '../../app/store';
import { formatShortDate, usd } from '../../lib/format';
import { PLAN_STATUS_LABEL } from '../../lib/status';
import { Burst, Token } from '../../ui/atoms';
import { EvidenceStrip, Runway, StatusBadge } from '../../ui/molecules';
import styles from './queue.module.css';
import type { QueueRow } from './useQueue';

const daysLabel = (days: number): string => {
  if (days < 0) return `${-days} d late`;
  if (days === 0) return 'Today';
  return `${days} days`;
};

/** What the leading mark of a row says, in words. */
const leadText = ({ plan, planStale, candidate }: QueueRow): string | null => {
  if (plan) {
    const state = planStale
      ? 'plan needs review'
      : plan.status !== 'open'
        ? PLAN_STATUS_LABEL[plan.status].toLowerCase()
        : `follow-up ${formatShortDate(plan.followUpDate)}`;
    return `${plan.kind === 'intervention' ? 'Intervention' : 'Information requested'}, ${state}`;
  }
  return candidate?.rationale ?? null;
};

/**
 * The leading mark of a row is where an intervention token lands. A solid
 * token is committed here, a dashed ring is where one is suggested to go, and
 * a hatched disc is an information request, which uses no token.
 */
function Lead({ row, moment }: { row: QueueRow; moment: Moment | null }) {
  const { plan, candidate } = row;
  const has = (kind: MomentKind) => moment?.kinds.includes(kind) ?? false;
  return (
    <span className={styles.lead} title={leadText(row) ?? undefined} aria-hidden>
      <span className={styles.leadMark}>
        {plan?.kind === 'intervention' && <Token state="solid" size="1rem" slot={plan.slot} />}
        {plan?.kind === 'needs_info' && <span className={styles.infoMark} />}
        {!plan && candidate?.suggested && <Token state="ghost" size="1rem" />}
        {/* The token has landed: a shock wave, timed to its arrival. */}
        {has('decision') && <Burst kind="decision" delayed />}
        {has('question') && <Burst kind="question" />}
        {has('released') && <Burst kind="released" />}
      </span>
    </span>
  );
}

export function AccountRow({ row, search, selected }: { row: QueueRow; search: string; selected: boolean }) {
  const { state } = useWorkbench();
  const { account, attention, plan } = row;
  const moment = useMoment(account.id);

  return (
    <li style={{ viewTransitionName: `row-${account.id}`, viewTransitionClass: 'row' } as CSSProperties}>
      <Link
        to={{ pathname: `/accounts/${account.id}`, search }}
        className={styles.row}
        aria-current={selected ? 'page' : undefined}
        viewTransition
      >
        <Lead row={row} moment={moment} />
        <span className={styles.body}>
          <span className={styles.rowTop}>
            <span className={styles.name}>{account.name}</span>{' '}
            <span className={styles.statusSpot}>
              <StatusBadge status={attention.status} />
              {moment?.kinds.includes('raised') && <Burst kind="raised" />}
              {moment?.kinds.includes('settled') && <Burst kind="settled" />}
            </span>
            <span className={styles.acv}>
              <span className="sr-only"> Annual contract value </span>
              {usd(account.acvUsd)}
            </span>
          </span>
          <span className={styles.time}>
            <Runway
              daysToRenewal={attention.daysToRenewal}
              followUpInDays={plan ? daysBetween(state.sampleDay, plan.followUpDate) : undefined}
              windowDays={THRESHOLDS.actionWindowDays}
              urgent={attention.status === 'act_now'}
            />
            <span className={styles.days} aria-hidden>
              {daysLabel(attention.daysToRenewal)}
            </span>
          </span>
          <EvidenceStrip
            account={account}
            attention={attention}
            learned={moment?.kinds.includes('learned') ? moment.signal : undefined}
          />
          {/* Read after the name and the readings, not before them. */}
          {leadText(row) && <span className="sr-only"> {leadText(row)}</span>}
        </span>
      </Link>
    </li>
  );
}

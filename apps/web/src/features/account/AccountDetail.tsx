import { assessAttention, daysBetween, suggestAllocation, THRESHOLDS, type Attention } from '@rw/domain';
import { ArrowLeft, ChevronRight, History, SearchX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { useWorkbench } from '../../app/store';
import { useShellUi } from '../../app/ui';
import { cx, formatDate, renewsIn, usd } from '../../lib/format';
import { STATUS_META } from '../../lib/status';
import { Burst, Button, Token } from '../../ui/atoms';
import { EmptyState, Runway, Sheet, StatusBadge } from '../../ui/molecules';
import { useSelectedAccountId } from '../queue/useQueue';
import styles from './account.module.css';
import { ActivityLog } from './ActivityLog';
import { HypothesesPanel } from './HypothesesPanel';
import { PlanPanel } from './PlanPanel';
import { SignalsPanel } from './SignalsPanel';

const TABS = [
  ['signals', 'Signals'],
  ['hypotheses', 'Hypotheses'],
  ['plan', 'Plan'],
] as const;
type Tab = (typeof TABS)[number][0];

/** Why the account has its status: the reasons, the suggestion, and how to read them. */
function WhyContent({
  attention,
  rationale,
  suggested,
  onOpenGuide,
}: {
  attention: Attention;
  rationale?: string;
  suggested?: boolean;
  onOpenGuide: () => void;
}) {
  return (
    <>
      <h2 className={styles.whyTitle}>Why this account is in “{STATUS_META[attention.status].label}”</h2>
      <ul className={styles.reasons}>
        {attention.reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
      {rationale && (
        <p className={styles.suggestion}>
          {suggested && <Token state="ghost" size="0.875rem" />}
          <span>{rationale}</span>
        </p>
      )}
      <button type="button" className={styles.linkButton} onClick={onOpenGuide}>
        Fixed rules, not a prediction. Contract value plays no part. How it works
      </button>
    </>
  );
}

/** One account on stage: who it is, why it is here, and the three panels. */
export function AccountDetail() {
  const { accountId: routeId } = useParams();
  const accountId = useSelectedAccountId();
  const { search } = useLocation();
  const { state, moment: current } = useWorkbench();
  const { openGuide } = useShellUi();
  const account = state.accounts.find((a) => a.id === accountId);
  const heading = useRef<HTMLHeadingElement>(null);
  const [tab, setTab] = useState<Tab>('signals');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [whyOpen, setWhyOpen] = useState(false);

  // Move focus to the account name when the manager opens an account, so
  // keyboard and screen reader users land on the new content.
  useEffect(() => {
    if (routeId) heading.current?.focus({ preventScroll: true });
    setTab('signals');
  }, [routeId]);

  if (!account) {
    return (
      <EmptyState icon={<SearchX />} title="Account not found" action={<Link to="/">Back to the accounts</Link>}>
        There is no account with this address in the sample data.
      </EmptyState>
    );
  }

  const attention = assessAttention(account, state.sampleDay);
  const moment = current?.accountId === account.id ? current : null;
  const candidate = suggestAllocation(state).find((c) => c.account.id === account.id);
  const plan = state.plans[account.id];
  const changes = state.events.filter((e) => e.accountId === account.id).length;


  return (
    <article className={styles.cockpit} aria-labelledby="account-title">
      <header className={styles.head}>
        <div className={styles.identity}>
          <div className={styles.titleRow}>
            <Link to={{ pathname: '/', search }} className={styles.back} aria-label="All accounts" viewTransition>
              <ArrowLeft aria-hidden />
            </Link>
            <h1 className={styles.title} id="account-title" tabIndex={-1} ref={heading}>
              {account.name}
            </h1>
            <span className={styles.spot}>
              <StatusBadge status={attention.status} />
              {moment?.kinds.includes('raised') && <Burst kind="raised" />}
              {moment?.kinds.includes('settled') && <Burst kind="settled" />}
            </span>
            <div className={styles.headActions}>
              <Button size="small" icon={<History aria-hidden />} onClick={() => setHistoryOpen(true)}>
                <span className={styles.historyLabel}>History{changes > 0 ? ` · ${changes}` : ''}</span>
              </Button>
            </div>
          </div>
          <dl className={styles.facts}>
            <div className={styles.fact}>
              <dt>Contract value</dt>
              <dd>
                <span className={styles.factFigure}>{usd(account.acvUsd)}</span>
                <span className={styles.factNote}>per year</span>
              </dd>
            </div>
            <div className={styles.fact}>
              <dt>Renewal</dt>
              <dd>
                <span className={styles.factFigure}>{formatDate(account.renewalDate)}</span>
                <span className={styles.factNote}>{renewsIn(attention.daysToRenewal)}</span>
              </dd>
            </div>
            <div className={styles.fact}>
              <dt>Account owner</dt>
              <dd>
                {account.accountOwner}
                <span className={styles.factNote}>follows through</span>
              </dd>
            </div>
          </dl>
        </div>

        <div className={styles.context}>
          <div className={styles.timeline}>
            <div className={styles.timelineTitle}>
              <span>Time before renewal</span>
              <span className={styles.timelineKey} aria-hidden>
                <span className={styles.key}>
                  <span className={styles.keyWindow} />
                  Action window
                </span>
                <span className={styles.key}>
                  <span className={cx(styles.keyDot, attention.status === 'act_now' && styles.keyUrgent)} />
                  Renewal
                </span>
                {plan && (
                  <span className={styles.key}>
                    <span className={styles.keyTick} />
                    Follow-up
                  </span>
                )}
              </span>
            </div>
            <Runway
              large
              daysToRenewal={attention.daysToRenewal}
              followUpInDays={plan ? daysBetween(state.sampleDay, plan.followUpDate) : undefined}
              windowDays={THRESHOLDS.actionWindowDays}
              urgent={attention.status === 'act_now'}
            />
          </div>
          <div className={styles.why}>
            <WhyContent
              attention={attention}
              rationale={candidate?.rationale}
              suggested={candidate?.suggested}
              onOpenGuide={openGuide}
            />
          </div>
          {/* On a phone the reasons open in a drawer, so the account fits one screen. */}
          <button type="button" className={styles.whyButton} onClick={() => setWhyOpen(true)}>
            <span>
              Why “{STATUS_META[attention.status].label}”?
              <span className={styles.whyCount}>
                {' '}
                {attention.reasons.length} reason{attention.reasons.length === 1 ? '' : 's'}
              </span>
            </span>
            <ChevronRight aria-hidden />
          </button>
        </div>
      </header>

      <div className={styles.tabs} role="tablist" aria-label="Account sections">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            className={styles.tab}
            aria-selected={tab === key}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className={styles.panels} data-tab={tab}>
        <SignalsPanel account={account} attention={attention} />
        <HypothesesPanel account={account} />
        <PlanPanel key={account.id} account={account} attention={attention} />
      </div>

      <Sheet open={whyOpen} onClose={() => setWhyOpen(false)} title={`Why ${account.name} is here`}>
        <div className={styles.why}>
          <WhyContent
            attention={attention}
            rationale={candidate?.rationale}
            suggested={candidate?.suggested}
            onOpenGuide={() => {
              // One sheet at a time: this one leaves before the guide arrives.
              setWhyOpen(false);
              window.setTimeout(openGuide, 320);
            }}
          />
        </div>
      </Sheet>

      <Sheet
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title={`${account.name} history`}
        description="Every change made to this account in this browser, newest first."
      >
        <ActivityLog accountId={account.id} />
      </Sheet>
    </article>
  );
}

import { committedInterventions, coverage, THRESHOLDS } from '@rw/domain';
import { Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button, Token } from '../ui/atoms';
import { Callout, Sheet } from '../ui/molecules';
import styles from './shell.module.css';
import { useWorkbench } from './store';

/**
 * The tray: this week's interventions, as tokens.
 *
 * How many there are is a fact about one week, not a rule of the product, so
 * the manager sets it. A free token sits here; a committed one leaves its
 * socket and lands on the account. Pressing the tray opens the week: the
 * limit, where each intervention went, and the coverage figure explained.
 */
export function Tray() {
  const { state, dispatch } = useWorkbench();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const committed = committedInterventions(state);
  const capacity = state.weeklyCapacity;
  const { eligible, covered } = coverage(state);

  const slots = Array.from({ length: capacity }, (_, slot) => {
    const plan = committed.find((p) => p.kind === 'intervention' && p.slot === slot);
    return { slot, account: plan && state.accounts.find((a) => a.id === plan.accountId) };
  });

  const setCapacity = (next: number) => {
    const result = dispatch({ type: 'setCapacity', capacity: next });
    setError(result.ok ? undefined : result.errors.capacity);
  };

  const close = () => {
    setOpen(false);
    setError(undefined);
  };

  return (
    <>
      <button type="button" className={styles.tray} onClick={() => setOpen(true)} aria-haspopup="dialog">
        <span className={styles.trayLabel}>This week</span>
        <span className={styles.tokens}>
          {slots.map(({ slot, account }) =>
            // A free token lives here. A committed one is drawn on its account row.
            account ? (
              <Token key={slot} state="socket" size="1.375rem" />
            ) : (
              <Token key={slot} state="solid" size="1.375rem" slot={slot} />
            ),
          )}
          {capacity === 0 && <span className={styles.trayNone}>none</span>}
        </span>
        <span className={styles.trayText}>
          <strong>
            {committed.length} of {capacity}
            <span className={styles.long}> interventions committed</span>
          </strong>
          <span className={styles.long}>
            {covered} of {eligible} accounts needing attention have a plan
          </span>
        </span>
      </button>

      <Sheet
        open={open}
        onClose={close}
        title="This week"
        description="How many accounts you can personally intervene with changes from week to week. Set it here; the queue suggests where they could go."
      >
        <div className={styles.week}>
          <div className={styles.stepper}>
            <span className={styles.stepperLabel} id="capacity-label">
              Interventions this week
            </span>
            <div className={styles.stepperControl} role="group" aria-labelledby="capacity-label">
              <Button
                icon={<Minus aria-hidden />}
                aria-label="One fewer intervention"
                disabled={capacity <= 0}
                onClick={() => setCapacity(capacity - 1)}
              />
              <output className={styles.stepperValue} aria-live="polite">
                {capacity}
              </output>
              <Button
                icon={<Plus aria-hidden />}
                aria-label="One more intervention"
                disabled={capacity >= THRESHOLDS.maxWeeklyInterventions}
                onClick={() => setCapacity(capacity + 1)}
              />
            </div>
          </div>
          {error && (
            <Callout tone="warn" live>
              {error}
            </Callout>
          )}

          {capacity > 0 && (
            <ul className={styles.weekSlots}>
              {slots.map(({ slot, account }) => (
                <li key={slot} className={styles.weekSlot}>
                  <Token state={account ? 'solid' : 'socket'} size="1.25rem" />
                  <span className={styles.weekSlotLabel}>Intervention {slot + 1}</span>
                  {account ? (
                    <Link to={`/accounts/${account.id}`} onClick={close}>
                      {account.name}
                    </Link>
                  ) : (
                    <span className={styles.weekSlotFree}>Free</span>
                  )}
                </li>
              ))}
            </ul>
          )}

          <div className={styles.weekMetric}>
            <p>
              <strong>
                {covered} of {eligible}
              </strong>{' '}
              accounts that need attention before a renewal in the next {THRESHOLDS.actionWindowDays} days have a
              timely, evidence-backed plan.
            </p>
            <p className={styles.weekNote}>
              This counts plans, including information requests. It measures whether a plan exists, not whether
              the account renews.
            </p>
          </div>
        </div>
      </Sheet>
    </>
  );
}

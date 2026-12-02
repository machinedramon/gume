import { SIGNAL_KEYS, SIGNAL_LABELS, type Account, type Attention, type SignalKey } from '@rw/domain';
import { Activity, LifeBuoy, UserRound, Wallet } from 'lucide-react';
import { cx } from '../../lib/format';
import { shortReading } from '../../lib/readings';
import styles from './molecules.module.css';

export const SIGNAL_ICONS: Record<SignalKey, typeof Activity> = {
  adoption: Activity,
  support: LifeBuoy,
  sponsor: UserRound,
  budget: Wallet,
};

/**
 * The four readings of an account in fixed columns, so a queue of accounts
 * can be scanned downwards. A cell is plain when the reading is fine, tinted
 * with the accent when a risk rule matched it, and hatched when it is missing.
 */
export function EvidenceStrip({
  account,
  attention,
  learned,
}: {
  account: Account;
  attention: Attention;
  /** The reading that has just stopped being unknown, if any. */
  learned?: SignalKey;
}) {
  const risky = new Set(attention.concerns.map((c) => c.signal));
  return (
    <span className={styles.strip}>
      {SIGNAL_KEYS.map((key) => {
        const Icon = SIGNAL_ICONS[key];
        const unknown = account.signals[key].kind === 'unknown';
        return (
          <span
            key={key}
            className={cx(
              styles.cell,
              risky.has(key) && styles.cellRisk,
              unknown && styles.cellUnknown,
              learned === key && styles.learned,
            )}
            title={SIGNAL_LABELS[key]}
          >
            <Icon aria-hidden />
            <span className="sr-only">{SIGNAL_LABELS[key]} </span>
            <span className={styles.cellValue}>
              {shortReading(account, key)}
              {risky.has(key) && <span className="sr-only"> (risk signal)</span>}
            </span>
          </span>
        );
      })}
    </span>
  );
}

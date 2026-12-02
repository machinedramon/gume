import { ArrowRight } from 'lucide-react';
import { useWorkbench } from '../../app/store';
import { cx, formatTimestamp } from '../../lib/format';
import { StatusBadge } from '../../ui/molecules';
import styles from './account.module.css';

/** The account's change log, shown inside the History sheet. */
export function ActivityLog({ accountId }: { accountId: string }) {
  const { state } = useWorkbench();
  const events = state.events.filter((e) => e.accountId === accountId);

  if (events.length === 0) return <p className={styles.muted}>Nothing has been changed yet.</p>;

  return (
    <ol className={styles.events}>
      {events.map((event) => (
        <li key={event.id} className={cx(styles.event, event.statusChange && styles.eventChange)}>
          <span className={styles.eventTime}>{formatTimestamp(event.at)}</span>
          <span>{event.summary}</span>
          {event.statusChange && (
            <span className={styles.change}>
              <span className="sr-only">Status changed from</span>
              <StatusBadge status={event.statusChange.from} />
              <ArrowRight aria-hidden />
              <span className="sr-only">to</span>
              <StatusBadge status={event.statusChange.to} />
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

import { Outlet, useParams } from 'react-router';
import { AccountQueue } from './AccountQueue';
import styles from './queue.module.css';

/**
 * The manager's cockpit: the queue on the left, one account on stage on the
 * right. On a phone there is room for one of them at a time.
 */
export function WorkbenchLayout() {
  const { accountId } = useParams();
  return (
    <div className={styles.layout} data-view={accountId ? 'detail' : 'queue'}>
      <aside className={styles.queue} aria-label="Account queue">
        <AccountQueue />
      </aside>
      <div className={styles.pane}>
        <Outlet />
      </div>
    </div>
  );
}

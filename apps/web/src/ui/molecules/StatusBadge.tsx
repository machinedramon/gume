import type { AttentionStatus } from '@rw/domain';
import { cx } from '../../lib/format';
import { STATUS_META } from '../../lib/status';
import styles from './molecules.module.css';

/**
 * Status as a glyph and a word, never colour alone. The glyph follows the
 * product's grammar: filled accent needs a decision, hatched is unknown,
 * outlined is observed but not urgent, a dot is quiet.
 */
export function StatusBadge({ status }: { status: AttentionStatus }) {
  return (
    <span className={cx(styles.status, styles[`status-${status}`])}>
      <span className={styles.glyph} aria-hidden />
      {STATUS_META[status].label}
    </span>
  );
}

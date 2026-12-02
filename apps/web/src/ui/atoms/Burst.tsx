import { cx } from '../../lib/format';
import styles from './burst.module.css';

/** The shapes a moment is drawn with. Each is one gesture of the mark. */
export type BurstKind = 'decision' | 'question' | 'released' | 'raised' | 'settled' | 'done';

/**
 * A moment, drawn around whatever it is placed in.
 *
 * The parent must be positioned; the burst centres itself on it and does not
 * take part in layout or receive clicks. It is mounted only while the moment
 * is current, so its animation plays once, from the start, each time.
 *
 * `delayed` holds the animation until an intervention token has finished its
 * flight, so the shock wave starts when the token lands and not before.
 */
export function Burst({ kind, delayed }: { kind: BurstKind; delayed?: boolean }) {
  return (
    <span className={cx(styles.burst, styles[kind], delayed && styles.delayed)} aria-hidden>
      <span className={styles.ring} />
      <span className={styles.ring} />
    </span>
  );
}

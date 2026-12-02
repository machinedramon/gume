import { cx } from '../../lib/format';
import styles from './molecules.module.css';

interface RunwayProps {
  daysToRenewal: number;
  /** Days from the sample day to the plan's follow-up, when there is a plan. */
  followUpInDays?: number;
  /** Width of the action window, in days. */
  windowDays: number;
  /** The renewal is inside the window and a risk signal is observed. */
  urgent?: boolean;
  /** Detail size, with a labelled scale underneath. */
  large?: boolean;
}

/** Days shown from left (today) to right. Later renewals sit at the edge. */
const HORIZON = 60;
const position = (days: number): number => Math.min(Math.max(days, 0), HORIZON) / HORIZON;

/**
 * Time before renewal, drawn to scale: today on the left, the action window
 * shaded, the renewal as a diamond and the plan's follow-up as a tick. The
 * same picture on every account makes urgency comparable at a glance.
 */
export function Runway({ daysToRenewal, followUpInDays, windowDays, urgent, large }: RunwayProps) {
  const beyond = daysToRenewal > HORIZON;
  const label =
    `Renewal ${daysToRenewal >= 0 ? `in ${daysToRenewal} days` : `${-daysToRenewal} days ago`}` +
    (followUpInDays !== undefined ? `, follow-up in ${followUpInDays} days` : '') +
    `. Action window: ${windowDays} days.`;

  return (
    <span style={{ display: 'block' }}>
      <span className={cx(styles.runway, large && styles.runwayLarge)} role="img" aria-label={label} style={{ display: 'block' }}>
        <span className={styles.runwayWindow} style={{ width: `${position(windowDays) * 100}%` }} />
        <span className={styles.runwayAxis} />
        <span className={styles.runwayToday} />
        {followUpInDays !== undefined && (
          <span className={styles.runwayFollowUp} style={{ left: `${position(followUpInDays) * 100}%` }} />
        )}
        <span
          className={cx(styles.runwayRenewal, urgent && styles.runwayUrgent, beyond && styles.runwayBeyond)}
          style={{ left: `${position(daysToRenewal) * 100}%` }}
        />
      </span>
      {large && (
        <span className={styles.runwayLegend} aria-hidden style={{ display: 'block' }}>
          <span style={{ left: 0 }}>Today</span>
          <span style={{ left: `${position(windowDays) * 100}%`, transform: 'translateX(-50%)' }}>
            {windowDays} days
          </span>
          <span style={{ right: 0 }}>{HORIZON}+ days</span>
        </span>
      )}
    </span>
  );
}

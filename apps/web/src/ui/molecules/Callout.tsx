import { CircleCheck, Info, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { cx } from '../../lib/format';
import styles from './molecules.module.css';

type CalloutTone = 'warn' | 'info' | 'success' | 'danger' | 'neutral';

const ICONS = { warn: TriangleAlert, danger: TriangleAlert, info: Info, neutral: Info, success: CircleCheck };

interface CalloutProps {
  tone?: CalloutTone;
  title?: string;
  children: ReactNode;
  /** Announce to screen readers when it appears. */
  live?: boolean;
}

export function Callout({ tone = 'neutral', title, children, live }: CalloutProps) {
  const Icon = ICONS[tone];
  return (
    <div className={cx(styles.callout, styles[`callout-${tone}`])} role={live ? 'status' : undefined}>
      <Icon aria-hidden />
      <div>
        {title && <p className={styles.calloutTitle}>{title}</p>}
        {children}
      </div>
    </div>
  );
}

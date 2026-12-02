import type { ReactNode } from 'react';
import { cx } from '../../lib/format';
import styles from './atoms.module.css';

export type Tone = 'act' | 'info' | 'watch' | 'track' | 'neutral' | 'brand';

interface BadgeProps {
  tone?: Tone;
  /** Dashed outline: used for anything unknown or not yet agreed. */
  dashed?: boolean;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Badge({ tone = 'neutral', dashed, icon, children, className }: BadgeProps) {
  return (
    <span className={cx(styles.badge, styles[`tone-${tone}`], dashed && styles.dashed, className)}>
      {icon}
      {children}
    </span>
  );
}

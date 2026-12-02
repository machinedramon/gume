import type { ReactNode } from 'react';
import { cx } from '../../lib/format';
import styles from './molecules.module.css';

interface SectionProps {
  /** Small label above the title, e.g. "1 · Observed". */
  step?: string;
  title: string;
  lede?: string;
  action?: ReactNode;
  children: ReactNode;
  id?: string;
  /** Sets the top rule: solid for observed, dashed for interpreted, heavy for agreed. */
  kind?: 'observed' | 'interpreted' | 'agreed';
}

export function Section({ step, title, lede, action, children, id, kind }: SectionProps) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section className={cx(styles.section, kind && styles[`section-${kind}`])} aria-labelledby={headingId} id={id}>
      <header className={styles.sectionHead}>
        <div>
          {step && (
            <span className={styles.sectionStep}>
              <span className={styles.sectionGlyph} aria-hidden />
              {step}
            </span>
          )}
          <h2 className={styles.sectionTitle} id={headingId}>
            {title}
          </h2>
          {lede && <p className={styles.sectionLede}>{lede}</p>}
        </div>
        {action}
      </header>
      <div className={styles.sectionBody}>{children}</div>
    </section>
  );
}

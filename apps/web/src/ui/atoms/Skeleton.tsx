import styles from './atoms.module.css';

/** Placeholder for content that is being fetched over the network. */
export function Skeleton({ width = '100%', height = '0.875rem' }: { width?: string; height?: string }) {
  return <span className={styles.skeleton} style={{ width, height }} aria-hidden />;
}

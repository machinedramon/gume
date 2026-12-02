import type { CSSProperties } from 'react';
import { cx } from '../../lib/format';
import styles from './atoms.module.css';

interface TokenProps {
  /**
   * solid: an intervention, free in the tray or committed to an account.
   * socket: the empty place a token left behind.
   * ghost: where the next token is suggested to go.
   */
  state: 'solid' | 'socket' | 'ghost';
  size?: string;
  /**
   * Set on the two real tokens only. The same name in the tray and on the
   * account row is what makes the browser animate the token between them.
   */
  slot?: number;
}

/** One of the manager's two weekly interventions, drawn as a physical token. */
export function Token({ state, size = '1rem', slot }: TokenProps) {
  const style = {
    '--token-size': size,
    ...(slot !== undefined ? { viewTransitionName: `token-${slot}`, viewTransitionClass: 'token' } : {}),
  } as CSSProperties;
  return (
    <span
      className={cx(
        styles.token,
        state === 'solid' && styles.tokenSolid,
        state === 'socket' && styles.tokenSocket,
        state === 'ghost' && styles.tokenGhost,
      )}
      style={style}
      aria-hidden
    />
  );
}

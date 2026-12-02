import { X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { cx } from '../../lib/format';
import { Button } from '../atoms';
import styles from './molecules.module.css';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  /** Wider, for reading. */
  wide?: boolean;
}

/** Longest the closing animation may take before the sheet is closed anyway. */
const CLOSE_FALLBACK_MS = 450;
/** Pull the drawer down by this many pixels and it closes. */
const DISMISS_DISTANCE = 110;
/** Or flick it faster than this, in pixels per millisecond. */
const DISMISS_VELOCITY = 0.6;

const isDrawer = (): boolean => window.matchMedia('(max-width: 720px)').matches;

/**
 * Everything that is not on the main screen opens in a sheet: a centred
 * dialog on a wide screen, a drawer rising from the bottom on a phone.
 *
 * It closes with the X, with Escape, with a click outside, and on a phone by
 * pulling it down from its handle. Opening and closing are both animated.
 *
 * It is a native <dialog>, so the focus trap and the inert page behind it
 * come from the browser. Content is mounted only while the sheet is on
 * screen, which resets any form inside it each time.
 */
export function Sheet({ open, onClose, title, description, children, wide }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // Content stays mounted through the closing animation.
  const [mounted, setMounted] = useState(open);
  const drag = useRef<{ startY: number; lastY: number; lastT: number; velocity: number } | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;

    if (open) {
      setMounted(true);
      delete dialog.dataset.closing;
      dialog.style.transform = '';
      if (!dialog.open) dialog.showModal();
      return;
    }
    if (!dialog.open) return;

    // Play the exit, then really close.
    dialog.dataset.closing = 'true';
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      delete dialog.dataset.closing;
      dialog.style.transform = '';
      dialog.style.transition = '';
      if (dialog.open) dialog.close();
      setMounted(false);
    };
    const onEnd = (event: AnimationEvent) => {
      if (event.target === dialog) finish();
    };
    dialog.addEventListener('animationend', onEnd);
    const timer = window.setTimeout(finish, CLOSE_FALLBACK_MS);
    return () => {
      dialog.removeEventListener('animationend', onEnd);
      window.clearTimeout(timer);
    };
  }, [open]);

  // A click on the backdrop lands on the dialog element itself.
  const onBackdrop = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === ref.current) onClose();
  };

  /* ── Pull down to close (drawer only) ─────────────────────────────────── */

  const onPointerDown = useCallback((event: PointerEvent<HTMLElement>) => {
    if (!isDrawer() || (event.target as HTMLElement).closest('button')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { startY: event.clientY, lastY: event.clientY, lastT: event.timeStamp, velocity: 0 };
    if (ref.current) ref.current.style.transition = 'none';
  }, []);

  const onPointerMove = useCallback((event: PointerEvent<HTMLElement>) => {
    const state = drag.current;
    const dialog = ref.current;
    if (!state || !dialog) return;
    const elapsed = event.timeStamp - state.lastT;
    if (elapsed > 0) state.velocity = (event.clientY - state.lastY) / elapsed;
    state.lastY = event.clientY;
    state.lastT = event.timeStamp;
    // It follows the finger down, and resists being pulled up.
    const offset = event.clientY - state.startY;
    dialog.style.transform = `translateY(${offset > 0 ? offset : offset / 6}px)`;
  }, []);

  const onPointerUp = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      const state = drag.current;
      const dialog = ref.current;
      drag.current = null;
      if (!state || !dialog) return;
      const offset = event.clientY - state.startY;
      dialog.style.transition = '';
      if (offset > DISMISS_DISTANCE || (offset > 24 && state.velocity > DISMISS_VELOCITY)) {
        // Leave from where the finger let go: the exit animation starts there.
        dialog.style.setProperty('--drag-from', `${offset}px`);
        dialog.style.transform = '';
        onClose();
      } else {
        dialog.style.transition = 'transform var(--base) var(--ease)';
        dialog.style.transform = '';
      }
    },
    [onClose],
  );

  return (
    <dialog
      ref={ref}
      className={cx(styles.sheet, wide && styles.sheetWide)}
      aria-labelledby={titleId}
      // Escape asks to close; the exit animation decides when it really does.
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={onBackdrop}
    >
      {mounted && (
        <div className={styles.sheetInner}>
          <header
            className={styles.sheetHead}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          >
            <span className={styles.sheetGrip} aria-hidden />
            <div>
              <h2 className={styles.sheetTitle} id={titleId}>
                {title}
              </h2>
              {description && <p className={styles.sheetText}>{description}</p>}
            </div>
            <Button variant="ghost" size="small" icon={<X aria-hidden />} aria-label="Close" onClick={onClose} />
          </header>
          <div className={styles.sheetBody}>{children}</div>
        </div>
      )}
    </dialog>
  );
}

import { Share, SquarePlus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '../../ui/atoms';
import styles from './install.module.css';

const KEY = 'gume/install-dismissed';
/** After "Not now", stay quiet for this long. */
const QUIET_DAYS = 14;
/** Let the person see the app before offering to keep it. */
const DELAY_MS = 2500;

const isStandalone = (): boolean =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** Safari on an iPhone or iPad: it can install, but only from its share menu. */
const isIosSafari = (): boolean => {
  const ua = navigator.userAgent;
  const ios = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return ios && /safari/i.test(ua) && !/crios|fxios|edgios/i.test(ua);
};

const dismissedRecently = (): boolean => {
  try {
    const at = Number(localStorage.getItem(KEY));
    return Number.isFinite(at) && at > 0 && Date.now() - at < QUIET_DAYS * 86_400_000;
  } catch {
    return false;
  }
};

interface InstallPromptProps {
  /** The browser has offered to install the app. */
  canInstall: boolean;
  install: () => Promise<void>;
  /** Something else has the screen (the intro); wait. */
  hold: boolean;
}

/**
 * A small card offering to install the app.
 *
 * It appears only when installing is actually possible: when the browser has
 * fired its install event, or on iOS Safari, where there is no such event and
 * the card shows the two taps instead. It waits a moment, never interrupts
 * the intro, and after "Not now" stays away for two weeks.
 */
export function InstallPrompt({ canInstall, install, hold }: InstallPromptProps) {
  const ios = !canInstall && isIosSafari() && !isStandalone();
  const eligible = (canInstall || ios) && !hold && !isStandalone();
  const [shown, setShown] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!eligible || dismissedRecently()) return;
    const timer = window.setTimeout(() => setShown(true), DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [eligible]);

  // Installed, or no longer possible: go away.
  useEffect(() => {
    if (!eligible) setShown(false);
  }, [eligible]);

  const close = (remember: boolean) => {
    if (remember) {
      try {
        localStorage.setItem(KEY, String(Date.now()));
      } catch {
        /* It may be offered again next visit; harmless. */
      }
    }
    setLeaving(true);
    window.setTimeout(() => {
      setShown(false);
      setLeaving(false);
    }, 220);
  };

  if (!shown) return null;

  return (
    <aside className={styles.card} data-leaving={leaving || undefined} role="dialog" aria-label="Install Gume">
      <img className={styles.icon} src="/icons/icon-192.png" alt="" width={56} height={56} />
      <div className={styles.text}>
        <p className={styles.title}>Install Gume</p>
        {ios ? (
          <p className={styles.body}>
            Tap <Share aria-label="Share" className={styles.inlineIcon} /> then{' '}
            <strong>
              Add to Home Screen <SquarePlus aria-hidden className={styles.inlineIcon} />
            </strong>
            . It opens full screen and works offline.
          </p>
        ) : (
          <p className={styles.body}>Its own window, one tap to open, and it works with no connection.</p>
        )}
        <div className={styles.actions}>
          {!ios && (
            <Button
              variant="primary"
              size="small"
              onClick={async () => {
                await install();
                close(false);
              }}
            >
              Install
            </Button>
          )}
          <Button variant="ghost" size="small" onClick={() => close(true)}>
            {ios ? 'Got it' : 'Not now'}
          </Button>
        </div>
      </div>
      <Button
        className={styles.close}
        variant="ghost"
        size="small"
        icon={<X aria-hidden />}
        aria-label="Dismiss"
        onClick={() => close(true)}
      />
    </aside>
  );
}

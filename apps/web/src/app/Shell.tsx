import { CircleHelp, ClipboardList, Download, LayoutList, Moon, RotateCcw, SearchX, Sun } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import { GuideSheet } from '../features/guide/GuideSheet';
import { InstallPrompt } from '../features/install/InstallPrompt';
import { Intro, shouldShowIntro } from '../features/intro/Intro';
import { formatDate } from '../lib/format';
import { Button } from '../ui/atoms';
import { Callout, ConfirmDialog, EmptyState, useToast } from '../ui/molecules';
import styles from './shell.module.css';
import { useWorkbench, type Moment } from './store';
import { useTheme } from './theme';
import { Tray } from './Tray';
import { ShellUiContext } from './ui';
import { useInstallPrompt } from './useInstallPrompt';

/**
 * The mark: a vermilion disc and a dashed ring, overlapping by a quarter.
 *
 * The disc is a decision made. The ring is what is still open: unknown,
 * unverified, undecided. They touch, because every decision is made next to
 * something still unknown, and they stay two shapes, because telling them
 * apart is the product's whole job.
 *
 * In the header it is alive. Whenever something happens in the workbench the
 * ring turns once, and when that something is a decision the disc beats.
 */
function Mark({ moment }: { moment: Moment | null }) {
  const decided = moment?.kinds.some((kind) => kind === 'decision' || kind === 'done') ?? false;
  return (
    <svg
      // Remounting restarts the animation for each new moment.
      key={moment?.id ?? 'still'}
      className={styles.mark}
      viewBox="0 0 30 18"
      data-moment={moment ? (decided ? 'decided' : 'open') : undefined}
      aria-hidden
    >
      <circle className={styles.markDisc} cx="9" cy="9" r="8" fill="var(--accent)" />
      <circle
        className={styles.markRing}
        cx="21"
        cy="9"
        r="7.25"
        fill="none"
        stroke="var(--ink)"
        strokeWidth="1.5"
        strokeDasharray="3 2.4"
      />
    </svg>
  );
}

/**
 * Tell the stylesheet which way the stage should travel for this change of
 * view. The flag is read by the view-transition rules and cleared afterwards,
 * so moving between accounts keeps its own, quieter transition.
 */
const travel = (direction: 'forward' | 'back') => () => {
  document.documentElement.dataset.nav = direction;
};

export function Shell() {
  const { state, recovered, moment, dispatch } = useWorkbench();
  const { theme, toggle } = useTheme();
  const { canInstall, install } = useInstallPrompt();
  const [confirming, setConfirming] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [introOpen, setIntroOpen] = useState(shouldShowIntro);
  const navigate = useNavigate();
  const notify = useToast();
  const { pathname } = useLocation();
  const onOwner = pathname.startsWith('/owner');
  const ui = useMemo(() => ({ openGuide: () => setGuideOpen(true) }), []);

  useEffect(() => {
    const timer = window.setTimeout(() => delete document.documentElement.dataset.nav, 700);
    return () => window.clearTimeout(timer);
  }, [onOwner]);

  const reset = () => {
    setConfirming(false);
    dispatch({ type: 'reset' });
    navigate('/');
    notify('Sample data restored');
  };

  return (
    <ShellUiContext.Provider value={ui}>
      <div className={styles.app}>
        <a className={styles.skip} href="#main">
          Skip to content
        </a>
        <header className={styles.header}>
          <Link to="/" className={styles.brand} aria-label="Gume, renewal workbench: home" onClick={travel('back')} viewTransition>
            <Mark moment={moment} />
            <span className={styles.wordmark}>gume</span>
          </Link>
          <nav className={styles.nav} aria-label="Views">
            <Link
              to="/"
              className={styles.navLink}
              aria-current={onOwner ? undefined : 'page'}
              onClick={travel('back')}
              viewTransition
            >
              {!onOwner && <span className={styles.marker} aria-hidden />}
              Manager
            </Link>
            <Link
              to="/owner"
              className={styles.navLink}
              aria-current={onOwner ? 'page' : undefined}
              onClick={travel('forward')}
              viewTransition
            >
              {onOwner && <span className={styles.marker} aria-hidden />}
              Account owner <span className={styles.navTag}>simulated</span>
            </Link>
            {/* The guide is not a view, so it never takes the marker: it opens a sheet. */}
            <button type="button" className={styles.navLink} onClick={() => setGuideOpen(true)}>
              <CircleHelp aria-hidden />
              Guide
            </button>
          </nav>

          <Tray />

          <div className={styles.actions}>
            <span
              className={styles.sampleDay}
              title="Renewal distances are measured from this fixed day, not from today's date."
            >
              Sample day <strong>{formatDate(state.sampleDay)}</strong>
            </span>
            {canInstall && (
              <Button
                className={styles.wideOnly}
                size="small"
                icon={<Download aria-hidden />}
                aria-label="Install Gume"
                onClick={install}
              />
            )}
            <Button
              size="small"
              icon={theme === 'dark' ? <Sun aria-hidden /> : <Moon aria-hidden />}
              aria-label={theme === 'dark' ? 'Switch to the light theme' : 'Switch to the dark theme'}
              onClick={toggle}
            />
            <Button
              className={styles.wideOnly}
              size="small"
              icon={<RotateCcw aria-hidden />}
              aria-label="Reset sample data"
              onClick={() => setConfirming(true)}
            />
          </div>
        </header>

        <main className={styles.main} id="main">
          {recovered && (
            <div className={styles.notice}>
              <Callout tone="warn" title="Saved data could not be read" live>
                It came from an older version of this prototype or was damaged, so the sample data was restored.
              </Callout>
            </div>
          )}
          <Outlet />
        </main>

        <nav className={styles.tabbar} aria-label="Views">
          <Link
            to="/"
            className={styles.tab}
            aria-current={onOwner ? undefined : 'page'}
            onClick={travel('back')}
            viewTransition
          >
            {!onOwner && <span className={styles.marker} aria-hidden />}
            <LayoutList aria-hidden />
            Accounts
          </Link>
          <Link
            to="/owner"
            className={styles.tab}
            aria-current={onOwner ? 'page' : undefined}
            onClick={travel('forward')}
            viewTransition
          >
            {onOwner && <span className={styles.marker} aria-hidden />}
            <ClipboardList aria-hidden />
            Owner
          </Link>
          <button type="button" className={styles.tab} onClick={() => setGuideOpen(true)}>
            <CircleHelp aria-hidden />
            Guide
          </button>
        </nav>
      </div>

      <GuideSheet
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        onReset={() => {
          setGuideOpen(false);
          window.setTimeout(() => setConfirming(true), 320);
        }}
        onInstall={canInstall ? install : undefined}
        onReplayIntro={() => {
          setGuideOpen(false);
          // Wait for the sheet to finish closing: while a modal is open the
          // rest of the page, the intro included, cannot take focus.
          window.setTimeout(() => setIntroOpen(true), 320);
        }}
      />
      <ConfirmDialog
        open={confirming}
        title="Reset sample data?"
        text="This removes every plan, hypothesis and signal update saved in this browser and restores the six starting accounts."
        confirmLabel="Reset"
        onConfirm={reset}
        onCancel={() => setConfirming(false)}
      />
      <InstallPrompt canInstall={canInstall} install={install} hold={introOpen} />
      {introOpen && <Intro onDone={() => setIntroOpen(false)} />}
    </ShellUiContext.Provider>
  );
}

export function NotFound() {
  return (
    <EmptyState icon={<SearchX />} title="This page does not exist" action={<Link to="/">Go to the accounts</Link>}>
      The address may be mistyped, or the link may be out of date.
    </EmptyState>
  );
}

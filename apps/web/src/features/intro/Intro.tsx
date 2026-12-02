import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { BOOM_AT, INTRO_LENGTH, playBoom, silentLevel, type Boom } from './boom';
import styles from './intro.module.css';

const isInstalled = (): boolean =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

const KEY = 'gume/intro';

/**
 * Where "already seen" is remembered decides how often the intro plays.
 *
 * In a browser tab it is remembered for good: a returning visitor goes
 * straight to the app. In the installed app it is remembered only for the
 * session, so every launch opens with the intro, the way an app opens with
 * its splash, while a reload inside the same launch does not repeat it.
 */
const memory = (): Storage => (isInstalled() ? sessionStorage : localStorage);

/** Every launch of the installed app; the first visit in a browser. Never under reduced motion. */
export const shouldShowIntro = (): boolean => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  try {
    return memory().getItem(KEY) !== 'seen';
  } catch {
    return false;
  }
};

const markSeen = (): void => {
  try {
    memory().setItem(KEY, 'seen');
  } catch {
    /* It will show again next time; harmless. */
  }
};

const easeOut = (x: number): number => 1 - (1 - x) ** 3;
const clamp = (x: number): number => Math.min(1, Math.max(0, x));

interface Palette {
  accent: string;
  ink: string;
}

/**
 * One frame. The picture is the product's mark acting out its own idea: the
 * dashed ring (not yet decided) and the vermilion disc (a decision) rush
 * together; when they meet, the decision lands and a shock wave goes out.
 * Every size on screen is scaled by `level`, the loudness at this instant.
 */
const draw = (
  g: CanvasRenderingContext2D,
  width: number,
  height: number,
  seconds: number,
  level: number,
  palette: Palette,
): void => {
  g.clearRect(0, 0, width, height);
  const cx = width / 2;
  const cy = height / 2;
  const unit = Math.min(width, height);
  const radius = unit * 0.045;

  if (seconds < BOOM_AT) {
    // Approach: slow, then sudden. The pair trembles as the sound rises.
    const p = (seconds / BOOM_AT) ** 3;
    const gap = unit * 0.34 * (1 - p);
    const shake = level * unit * 0.012;
    const jx = (Math.random() - 0.5) * shake;
    const jy = (Math.random() - 0.5) * shake;

    g.fillStyle = palette.accent;
    g.beginPath();
    g.arc(cx - gap + jx, cy + jy, radius, 0, Math.PI * 2);
    g.fill();

    g.strokeStyle = palette.ink;
    g.lineWidth = Math.max(2, unit * 0.005);
    g.setLineDash([radius * 0.5, radius * 0.38]);
    g.beginPath();
    g.arc(cx + gap - jx, cy - jy, radius * 0.92, seconds * 3, seconds * 3 + Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    return;
  }

  const since = seconds - BOOM_AT;

  // The shock wave: rings leaving one after another, thicker when louder.
  for (let i = 0; i < 4; i += 1) {
    const age = since - i * 0.09;
    if (age <= 0) continue;
    const travel = easeOut(clamp(age / 1.25));
    const alpha = (1 - travel) ** 1.6;
    if (alpha <= 0.01) continue;
    g.globalAlpha = alpha * (i === 0 ? 1 : 0.6);
    g.strokeStyle = i % 2 === 0 ? palette.accent : palette.ink;
    g.lineWidth = unit * (0.004 + level * 0.03) * (1 - travel * 0.6);
    g.beginPath();
    g.arc(cx, cy, radius + travel * unit * (0.62 + i * 0.1), 0, Math.PI * 2);
    g.stroke();
  }
  g.globalAlpha = 1;

  // The decision, landed: it swells with the sound and settles as it fades.
  g.fillStyle = palette.accent;
  g.beginPath();
  g.arc(cx, cy, radius * (1 + level * 1.5), 0, Math.PI * 2);
  g.fill();
};

/**
 * The opening: about two seconds of motion and sound, then the app. It does
 * not ask; it plays.
 *
 * Sound is a separate matter the page does not control: browsers allow it
 * only once the person has interacted with the site. So the intro tries to
 * play its sound, and where the browser refuses it plays the same animation
 * in silence, driven by an envelope with the sound's shape. A tap, a click or
 * any key skips it.
 */
export function Intro({ onDone }: { onDone: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [leaving, setLeaving] = useState(false);
  const boom = useRef<Boom | null>(null);

  const finish = useCallback(() => {
    markSeen();
    boom.current?.stop();
    boom.current = null;
    onDone();
  }, [onDone]);

  useEffect(() => {
    const el = canvas.current;
    const g = el?.getContext('2d');
    if (!el || !g) return finish();

    boom.current = playBoom();

    const css = getComputedStyle(document.documentElement);
    const palette: Palette = {
      accent: css.getPropertyValue('--accent').trim() || '#dc4520',
      ink: css.getPropertyValue('--ink').trim() || '#16150f',
    };

    const resize = () => {
      const ratio = window.devicePixelRatio || 1;
      el.width = Math.round(el.clientWidth * ratio);
      el.height = Math.round(el.clientHeight * ratio);
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const started = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const seconds = (now - started) / 1000;
      const level = boom.current ? boom.current.level() : silentLevel(seconds);
      draw(g, el.clientWidth, el.clientHeight, seconds, level, palette);
      // The wordmark breathes with the sound too.
      root.current?.style.setProperty('--level', level.toFixed(3));
      if (seconds >= BOOM_AT) root.current?.setAttribute('data-landed', 'true');
      if (seconds >= INTRO_LENGTH) return setLeaving(true);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    const onKey = () => finish();
    window.addEventListener('keydown', onKey);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onKey);
      boom.current?.stop();
      boom.current = null;
    };
  }, [finish]);

  // Fade out, then hand over to the app.
  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(finish, 420);
    return () => window.clearTimeout(timer);
  }, [leaving, finish]);

  return (
    <div
      ref={root}
      className={styles.intro}
      data-phase={leaving ? 'leaving' : 'playing'}
      role="dialog"
      aria-modal="true"
      aria-label="Gume intro"
      onPointerDown={finish}
      style={{ '--level': 0 } as CSSProperties}
    >
      <canvas ref={canvas} className={styles.canvas} aria-hidden />
      <p className={styles.wordmark} aria-hidden>
        gume
      </p>
      <button type="button" className="sr-only" onClick={finish} autoFocus>
        Skip the intro
      </button>
    </div>
  );
}

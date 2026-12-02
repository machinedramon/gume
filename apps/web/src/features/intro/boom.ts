/**
 * The intro's sound: a short riser, then a sonic boom, synthesised with the
 * Web Audio API. Nothing is downloaded; the sound is built from oscillators
 * and filtered noise each time.
 *
 * The caller reads `level()` every frame to drive the animation, so what you
 * see is the loudness of what you hear at that instant.
 */

/** Seconds from the start to the boom. The animation uses the same number. */
export const BOOM_AT = 0.5;
/** Seconds the whole intro lasts. */
export const INTRO_LENGTH = 2.3;

export interface Boom {
  /** Loudness right now, from 0 to 1. */
  level(): number;
  stop(): void;
}

const noiseBuffer = (ctx: AudioContext, seconds: number): AudioBuffer => {
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
};

/**
 * Loudness without sound, for when audio is off or unavailable: the same
 * shape the real sound has, so the animation looks the same either way.
 */
export const silentLevel = (seconds: number): number => {
  if (seconds < BOOM_AT) return 0.22 * (seconds / BOOM_AT) ** 2;
  return Math.exp(-(seconds - BOOM_AT) * 2.8);
};

/**
 * Start the sound, if the browser allows it at this moment. Returns null when
 * it does not, and the caller falls back to `silentLevel`.
 */
export const playBoom = (): Boom | null => {
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;

  let ctx: AudioContext;
  try {
    ctx = new Ctor();
  } catch {
    return null;
  }
  // Without a prior interaction the context starts suspended. Scheduling
  // against a clock that is not running would play the sound late, whenever
  // the person first taps, so in that case there is no sound at all.
  if (ctx.state !== 'running') {
    void ctx.close().catch(() => {});
    return null;
  }

  const t0 = ctx.currentTime + 0.03;
  const boomAt = t0 + BOOM_AT;

  const master = ctx.createGain();
  master.gain.value = 0.8;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -10;
  limiter.ratio.value = 12;
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  master.connect(limiter).connect(analyser).connect(ctx.destination);

  const noise = noiseBuffer(ctx, 2.5);

  // The riser: filtered noise sweeping upward, like air being pushed.
  const riser = ctx.createBufferSource();
  riser.buffer = noise;
  const riserFilter = ctx.createBiquadFilter();
  riserFilter.type = 'bandpass';
  riserFilter.Q.value = 1.2;
  riserFilter.frequency.setValueAtTime(180, t0);
  riserFilter.frequency.exponentialRampToValueAtTime(3200, boomAt);
  const riserGain = ctx.createGain();
  riserGain.gain.setValueAtTime(0.0001, t0);
  riserGain.gain.exponentialRampToValueAtTime(0.22, boomAt - 0.02);
  riserGain.gain.linearRampToValueAtTime(0, boomAt + 0.02);
  riser.connect(riserFilter).connect(riserGain).connect(master);
  riser.start(t0);
  riser.stop(boomAt + 0.05);

  // The boom's weight: a sine falling fast from a thump to a rumble.
  const sub = ctx.createOscillator();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(150, boomAt);
  sub.frequency.exponentialRampToValueAtTime(34, boomAt + 0.55);
  const subGain = ctx.createGain();
  subGain.gain.setValueAtTime(0.0001, boomAt);
  subGain.gain.exponentialRampToValueAtTime(1, boomAt + 0.012);
  subGain.gain.exponentialRampToValueAtTime(0.0001, boomAt + 1.5);
  sub.connect(subGain).connect(master);
  sub.start(boomAt);
  sub.stop(boomAt + 1.6);

  // Its body: a triangle an octave up, so small speakers hear it too.
  const body = ctx.createOscillator();
  body.type = 'triangle';
  body.frequency.setValueAtTime(110, boomAt);
  body.frequency.exponentialRampToValueAtTime(52, boomAt + 0.4);
  const bodyGain = ctx.createGain();
  bodyGain.gain.setValueAtTime(0.0001, boomAt);
  bodyGain.gain.exponentialRampToValueAtTime(0.45, boomAt + 0.01);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, boomAt + 0.7);
  body.connect(bodyGain).connect(master);
  body.start(boomAt);
  body.stop(boomAt + 0.8);

  // The crack: a burst of noise that closes down quickly.
  const crack = ctx.createBufferSource();
  crack.buffer = noise;
  const crackFilter = ctx.createBiquadFilter();
  crackFilter.type = 'lowpass';
  crackFilter.frequency.setValueAtTime(7000, boomAt);
  crackFilter.frequency.exponentialRampToValueAtTime(260, boomAt + 0.45);
  const crackGain = ctx.createGain();
  crackGain.gain.setValueAtTime(0.7, boomAt);
  crackGain.gain.exponentialRampToValueAtTime(0.0001, boomAt + 0.5);
  crack.connect(crackFilter).connect(crackGain).connect(master);
  crack.start(boomAt);
  crack.stop(boomAt + 0.55);

  // The tail: low rumble rolling away.
  const tail = ctx.createBufferSource();
  tail.buffer = noise;
  const tailFilter = ctx.createBiquadFilter();
  tailFilter.type = 'lowpass';
  tailFilter.frequency.value = 320;
  const tailGain = ctx.createGain();
  tailGain.gain.setValueAtTime(0.0001, boomAt);
  tailGain.gain.exponentialRampToValueAtTime(0.28, boomAt + 0.05);
  tailGain.gain.exponentialRampToValueAtTime(0.0001, boomAt + 1.6);
  tail.connect(tailFilter).connect(tailGain).connect(master);
  tail.start(boomAt);
  tail.stop(boomAt + 1.7);

  const samples = new Float32Array(analyser.fftSize);
  let smoothed = 0;

  return {
    level() {
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const sample of samples) sum += sample * sample;
      const rms = Math.sqrt(sum / samples.length);
      const target = Math.min(1, rms * 3.2);
      // Rise at once, fall gently: a hit should read as a hit.
      smoothed = target > smoothed ? target : smoothed * 0.9 + target * 0.1;
      return smoothed;
    },
    stop() {
      void ctx.close().catch(() => {});
    },
  };
};

/**
 * Two small in-memory guards for a public demo that spends money per call.
 * Both reset when the process restarts, which is acceptable for a prototype
 * with a single instance.
 */

export interface RateLimiter {
  /** True when the caller may proceed; records the attempt when it does. */
  take(key: string): boolean;
}

/** At most `max` calls per key in any `windowMs`, and `dailyMax` in total per day. */
export const createRateLimiter = (
  { max, windowMs, dailyMax }: { max: number; windowMs: number; dailyMax: number },
  now: () => number = Date.now,
): RateLimiter => {
  const hits = new Map<string, number[]>();
  let day = '';
  let today = 0;

  return {
    take(key) {
      const t = now();
      const currentDay = new Date(t).toISOString().slice(0, 10);
      if (currentDay !== day) {
        day = currentDay;
        today = 0;
        hits.clear();
      }
      const recent = (hits.get(key) ?? []).filter((at) => t - at < windowMs);
      if (recent.length >= max || today >= dailyMax) {
        hits.set(key, recent);
        return false;
      }
      recent.push(t);
      hits.set(key, recent);
      today += 1;
      return true;
    },
  };
};

export interface Cache<T> {
  get(key: string): T | undefined;
  set(key: string, value: T): void;
}

/** Bounded map: the oldest entry is evicted once `maxEntries` is reached. */
export const createCache = <T>(maxEntries: number): Cache<T> => {
  const store = new Map<string, T>();
  return {
    get: (key) => store.get(key),
    set(key, value) {
      if (store.size >= maxEntries) store.delete(store.keys().next().value as string);
      store.set(key, value);
    },
  };
};

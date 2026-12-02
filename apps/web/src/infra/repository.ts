import { SCHEMA_VERSION, seedState, type WorkbenchState } from '@rw/domain';

/**
 * Port: where the workbench state is kept.
 *
 * The app only knows this interface. The prototype ships the browser-storage
 * adapter below; a server-backed adapter would implement the same three
 * methods and nothing else in the app would change.
 */
export interface WorkbenchRepository {
  load(): { state: WorkbenchState; recovered: boolean };
  save(state: WorkbenchState): void;
  /** Call `listener` when another tab saves. Returns an unsubscribe function. */
  subscribe(listener: () => void): () => void;
}

const KEY = 'renewal-workbench/state';

const looksLikeState = (value: unknown): value is WorkbenchState => {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Partial<WorkbenchState>;
  return (
    v.schemaVersion === SCHEMA_VERSION &&
    typeof v.sampleDay === 'string' &&
    typeof v.weeklyCapacity === 'number' &&
    Array.isArray(v.accounts) &&
    Array.isArray(v.events) &&
    typeof v.plans === 'object' &&
    v.plans !== null &&
    typeof v.hypotheses === 'object' &&
    v.hypotheses !== null
  );
};

/**
 * Adapter: browser localStorage.
 *
 * Chosen for the prototype because every reviewer gets a private sandbox and
 * nothing has to be configured. The cost is that data stays in one browser.
 * Unreadable or out-of-date data is replaced by the seed, and the caller is
 * told so it can say so on screen instead of failing silently.
 */
export const createLocalStorageRepository = (storage: Storage = window.localStorage): WorkbenchRepository => ({
  load() {
    let raw: string | null = null;
    try {
      raw = storage.getItem(KEY);
    } catch {
      return { state: seedState(), recovered: false };
    }
    if (raw === null) return { state: seedState(), recovered: false };
    try {
      const parsed: unknown = JSON.parse(raw);
      if (looksLikeState(parsed)) return { state: parsed, recovered: false };
    } catch {
      /* fall through to recovery */
    }
    // Store the seed straight away, so the notice is shown once and not on
    // every reload until the first change.
    const state = seedState();
    this.save(state);
    return { state, recovered: true };
  },

  save(state) {
    try {
      storage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* Storage full or blocked: the session keeps working in memory. */
    }
  },

  subscribe(listener) {
    const onStorage = (event: StorageEvent) => {
      if (event.key === KEY) listener();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  },
});

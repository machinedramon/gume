import {
  apply,
  assessAttention,
  type Command,
  type CommandResult,
  type SignalKey,
  type WorkbenchState,
} from '@rw/domain';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { WorkbenchRepository } from '../infra/repository';

/**
 * Something that just happened and deserves to be shown, in the vocabulary of
 * the mark: the disc is a decision, the dashed ring is what is still open.
 *
 *   decision  an intervention was committed: the disc lands, a shock wave goes out
 *   question  an information request was recorded: a dashed ring goes out
 *   released  a plan was removed: the disc leaves, the open ring is back
 *   learned   a missing reading became known: the hatching is swept away
 *   raised    the account moved into "act now": a vermilion ring
 *   settled   the account moved out of "act now": a ring closes in and is gone
 *   done      the owner followed through: a solid ink ring
 */
export type MomentKind = 'decision' | 'question' | 'released' | 'learned' | 'raised' | 'settled' | 'done';

export interface Moment {
  id: number;
  accountId: string;
  kinds: MomentKind[];
  /** For "learned": which reading. */
  signal?: SignalKey;
}

/** How long a moment stays current, long enough for its animation to finish. */
const MOMENT_MS = 2600;

let momentId = 0;

/** Read what happened from the command and the state on either side of it. */
const momentOf = (before: WorkbenchState, command: Command, after: WorkbenchState): Moment | null => {
  if (command.type === 'reset' || command.type === 'setCapacity') return null;
  const { accountId } = command;
  const kinds: MomentKind[] = [];
  let signal: SignalKey | undefined;

  if (command.type === 'savePlan') {
    const was = before.plans[accountId]?.kind;
    const is = after.plans[accountId]?.kind;
    if (is === 'intervention' && was !== 'intervention') kinds.push('decision');
    if (is === 'needs_info' && was !== 'needs_info') kinds.push('question');
  } else if (command.type === 'removePlan') {
    if (before.plans[accountId]) kinds.push('released');
  } else if (command.type === 'ownerUpdate') {
    if (command.status === 'done') kinds.push('done');
  } else if (command.type === 'updateSignal') {
    const a = before.accounts.find((x) => x.id === accountId);
    const b = after.accounts.find((x) => x.id === accountId);
    if (a && b) {
      signal = command.update.signal;
      if (a.signals[signal].kind === 'unknown' && b.signals[signal].kind === 'known') kinds.push('learned');
      const from = assessAttention(a, before.sampleDay).status;
      const to = assessAttention(b, after.sampleDay).status;
      if (from !== to && to === 'act_now') kinds.push('raised');
      if (from === 'act_now' && to !== 'act_now') kinds.push('settled');
    }
  }

  return kinds.length ? { id: ++momentId, accountId, kinds, signal } : null;
};

interface Workbench {
  state: WorkbenchState;
  /** True when saved data could not be read and the seed was restored. */
  recovered: boolean;
  /** What just happened, for a couple of seconds, then null. */
  moment: Moment | null;
  dispatch: (command: Command, options?: DispatchOptions) => CommandResult;
}

const WorkbenchContext = createContext<Workbench | null>(null);

const context = {
  now: () => new Date().toISOString(),
  newId: () => crypto.randomUUID(),
};

const prefersReducedMotion = (): boolean =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const sheetIsOpen = (): boolean => document.querySelector('dialog[open]') !== null;

/** Run a state change inside a view transition when the browser supports it. */
const withTransition = (update: () => void): void => {
  if (!document.startViewTransition || prefersReducedMotion()) {
    update();
    return;
  }
  document.startViewTransition(() => flushSync(update));
};

/** How long to wait for a closing sheet before giving up on animating. */
const SHEET_WAIT_MS = 700;

/**
 * Show a state change on screen.
 *
 * A view transition lifts every named part of the page (queue rows, the
 * stage, tokens) into its own layer, and those layers are painted above an
 * open sheet. So while a sheet is open the change is shown at once, with no
 * transition. When the caller says the sheet is about to close (`afterSheet`),
 * the change waits for it to be gone and then animates, which is what lets a
 * token fly to its account after a plan is saved.
 */
const present = (update: () => void, afterSheet: boolean): void => {
  if (!sheetIsOpen()) return withTransition(update);
  if (!afterSheet) return update();

  const started = performance.now();
  const wait = () => {
    if (!sheetIsOpen()) return withTransition(update);
    if (performance.now() - started > SHEET_WAIT_MS) return update();
    requestAnimationFrame(wait);
  };
  requestAnimationFrame(wait);
};

export interface DispatchOptions {
  /** The sheet this command was sent from is closing: animate once it is gone. */
  afterSheet?: boolean;
}

interface Loaded {
  state: WorkbenchState;
  recovered: boolean;
  moment: Moment | null;
}

export function WorkbenchProvider({
  repository,
  children,
}: {
  repository: WorkbenchRepository;
  children: ReactNode;
}) {
  const [{ state, recovered, moment }, setLoaded] = useState<Loaded>(() => ({ ...repository.load(), moment: null }));
  const latest = useRef(state);
  latest.current = state;

  // Another tab saved: adopt its state so two tabs never disagree.
  useEffect(
    () =>
      repository.subscribe(() => setLoaded({ state: repository.load().state, recovered: false, moment: null })),
    [repository],
  );

  // A moment is current only while its animation plays.
  useEffect(() => {
    if (!moment) return;
    const timer = window.setTimeout(
      () => setLoaded((current) => (current.moment?.id === moment.id ? { ...current, moment: null } : current)),
      MOMENT_MS,
    );
    return () => window.clearTimeout(timer);
  }, [moment]);

  const dispatch = useCallback(
    (command: Command, options: DispatchOptions = {}): CommandResult => {
      const before = latest.current;
      const result = apply(before, command, context);
      if (result.ok && result.state !== before) {
        repository.save(result.state);
        latest.current = result.state;
        const next: Loaded = {
          state: result.state,
          recovered: false,
          moment: prefersReducedMotion() ? null : momentOf(before, command, result.state),
        };
        present(() => setLoaded(next), options.afterSheet ?? false);
      }
      return result;
    },
    [repository],
  );

  const value = useMemo(() => ({ state, recovered, moment, dispatch }), [state, recovered, moment, dispatch]);
  return <WorkbenchContext.Provider value={value}>{children}</WorkbenchContext.Provider>;
}

export const useWorkbench = (): Workbench => {
  const value = useContext(WorkbenchContext);
  if (!value) throw new Error('useWorkbench must be used inside WorkbenchProvider');
  return value;
};

/** The moment in progress on one account, if any. */
export const useMoment = (accountId: string): Moment | null => {
  const { moment } = useWorkbench();
  return moment?.accountId === accountId ? moment : null;
};

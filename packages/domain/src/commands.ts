import { readableDate } from './dates';
import type { Observed } from './observed';
import {
  committedInterventions,
  firstFreeSlot,
  interventionOption,
  isValid,
  validatePlan,
  type PlanField,
} from './plan';
import { assessAttention, THRESHOLDS } from './rules';
import { seedState } from './seed';
import type {
  Account,
  ActivityEvent,
  AdoptionReading,
  BudgetReading,
  Hypothesis,
  Plan,
  PlanDraft,
  PlanStatus,
  SignalKey,
  Signals,
  SponsorReading,
  SupportReading,
  WorkbenchState,
} from './types';

/* ── Describing readings ────────────────────────────────────────────────── */

export const SIGNAL_LABELS: Record<SignalKey, string> = {
  adoption: 'Adoption',
  support: 'Support',
  sponsor: 'Sponsor',
  budget: 'Budget',
};

const SPONSOR_TEXT: Record<SponsorReading['stance'], string> = {
  positive: 'Positive',
  neutral: 'Neutral',
  negative: 'Negative',
  unreachable: 'Unreachable',
};

const BUDGET_TEXT: Record<BudgetReading['state'], string> = {
  no_blocker_reported: 'No blocker reported',
  approval_pending: 'Approval pending',
  approved: 'Approved',
};

const supportText = (r: SupportReading): string => {
  if (r.state === 'none') return 'No unresolved issue';
  const severity = r.severity === 'critical' ? 'critical issue' : 'issue';
  return r.state === 'open' ? `Open ${severity}` : `Resolved ${severity}`;
};

/** The value of a reading in a few words. Unknown is always spelled out. */
export const describeReading = <K extends SignalKey>(signal: K, reading: Signals[K]): string => {
  if (reading.kind === 'unknown') return 'Unknown';
  switch (signal) {
    case 'adoption':
      return `${(reading.value as AdoptionReading).currentPct}%`;
    case 'support':
      return supportText(reading.value as SupportReading);
    case 'sponsor':
      return SPONSOR_TEXT[(reading.value as SponsorReading).stance];
    default:
      return BUDGET_TEXT[(reading.value as BudgetReading).state];
  }
};

/* ── Commands ───────────────────────────────────────────────────────────── */

export type SignalUpdate =
  | { signal: 'adoption'; reading: Observed<{ currentPct: number }> }
  | { signal: 'support'; reading: Observed<SupportReading> }
  | { signal: 'sponsor'; reading: Observed<SponsorReading> }
  | { signal: 'budget'; reading: Observed<BudgetReading> };

export type Command =
  | { type: 'updateSignal'; accountId: string; update: SignalUpdate }
  | { type: 'savePlan'; accountId: string; draft: PlanDraft }
  | { type: 'removePlan'; accountId: string }
  | { type: 'ownerUpdate'; accountId: string; status: PlanStatus; ownerNote: string }
  | { type: 'addHypothesis'; accountId: string; hypothesis: Omit<Hypothesis, 'id'> }
  | { type: 'removeHypothesis'; accountId: string; hypothesisId: string }
  | { type: 'setCapacity'; capacity: number }
  | { type: 'reset' };

export type CommandErrors = Partial<Record<PlanField | 'reading' | 'text' | 'account' | 'capacity', string>>;

export type CommandResult =
  | { ok: true; state: WorkbenchState }
  | { ok: false; errors: CommandErrors };

/** Side effects the pure core needs, supplied by the caller. */
export interface CommandContext {
  now: () => string;
  newId: () => string;
}

const fail = (errors: CommandErrors): CommandResult => ({ ok: false, errors });

const withEvent = (
  state: WorkbenchState,
  ctx: CommandContext,
  accountId: string,
  summary: string,
  statusChange?: ActivityEvent['statusChange'],
): WorkbenchState => ({
  ...state,
  events: [
    { id: ctx.newId(), accountId, at: ctx.now(), summary, ...(statusChange ? { statusChange } : {}) },
    ...state.events,
  ],
});

const applySignal = (account: Account, update: SignalUpdate): Account | string => {
  if (update.signal === 'adoption') {
    const { reading } = update;
    if (reading.kind === 'unknown') {
      return { ...account, signals: { ...account.signals, adoption: reading } };
    }
    const pct = reading.value.currentPct;
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      return 'Adoption must be a number from 0 to 100. If it is not known, mark it as unknown.';
    }
    const before = account.signals.adoption;
    const next: AdoptionReading = {
      currentPct: pct,
      // The last known reading becomes the comparison point for the drop rule.
      ...(before.kind === 'known' ? { previousPct: before.value.currentPct } : {}),
    };
    return { ...account, signals: { ...account.signals, adoption: { kind: 'known', value: next } } };
  }
  if (update.reading.kind === 'unknown' && !update.reading.reason.trim()) {
    return 'Say why the reading is not available.';
  }
  return { ...account, signals: { ...account.signals, [update.signal]: update.reading } };
};

/**
 * The only way state changes. Pure: same state, command and context always
 * give the same result. Every accepted command appends an activity event, and
 * a change of attention status is recorded on that event with both ends.
 */
export const apply = (
  state: WorkbenchState,
  command: Command,
  ctx: CommandContext,
): CommandResult => {
  if (command.type === 'reset') return { ok: true, state: seedState() };

  if (command.type === 'setCapacity') {
    const { capacity } = command;
    if (!Number.isInteger(capacity) || capacity < 0 || capacity > THRESHOLDS.maxWeeklyInterventions) {
      return fail({ capacity: `Choose a whole number from 0 to ${THRESHOLDS.maxWeeklyInterventions}.` });
    }
    const committed = committedInterventions(state);
    if (capacity < committed.length) {
      return fail({
        capacity: `${committed.length} intervention${committed.length === 1 ? ' is' : 's are'} already committed. Release one before lowering the limit.`,
      });
    }
    // Close any gap in the numbering, so no plan holds a slot that no longer exists.
    const plans = { ...state.plans };
    [...committed]
      .sort((a, b) => (a.kind === 'intervention' && b.kind === 'intervention' ? a.slot - b.slot : 0))
      .forEach((plan, slot) => {
        if (plan.kind === 'intervention') plans[plan.accountId] = { ...plan, slot };
      });
    return { ok: true, state: { ...state, weeklyCapacity: capacity, plans } };
  }

  const account = state.accounts.find((a) => a.id === command.accountId);
  if (!account) return fail({ account: 'This account no longer exists.' });

  switch (command.type) {
    case 'updateSignal': {
      const { update } = command;
      if (update.signal === 'adoption' && update.reading.kind === 'unknown' && !update.reading.reason.trim()) {
        return fail({ reading: 'Say why the reading is not available.' });
      }
      const updated = applySignal(account, update);
      if (typeof updated === 'string') return fail({ reading: updated });

      const before = assessAttention(account, state.sampleDay).status;
      const after = assessAttention(updated, state.sampleDay).status;
      const label = SIGNAL_LABELS[update.signal];
      const from = describeReading(update.signal, account.signals[update.signal]);
      const to = describeReading(update.signal, updated.signals[update.signal]);
      const next = {
        ...state,
        accounts: state.accounts.map((a) => (a.id === account.id ? updated : a)),
      };
      return {
        ok: true,
        state: withEvent(
          next,
          ctx,
          account.id,
          `${label} updated: ${from} → ${to}`,
          before === after ? undefined : { from: before, to: after },
        ),
      };
    }

    case 'savePlan': {
      const validation = validatePlan(command.draft, account, state);
      if (!isValid(validation)) return fail(validation.errors);

      const { draft } = command;
      const attention = assessAttention(account, state.sampleDay);
      const existing = state.plans[account.id];
      const base = {
        id: existing?.id ?? ctx.newId(),
        accountId: account.id,
        owner: draft.owner.trim(),
        followUpDate: draft.followUpDate,
        note: draft.note.trim(),
        status: 'open' as const,
        ownerNote: '',
        createdOn: state.sampleDay,
        basedOn: [...attention.concerns.map((c) => c.ruleId), ...attention.gaps.map((g) => g.ruleId)],
      };
      const plan: Plan =
        draft.kind === 'intervention' && draft.intervention
          ? {
              ...base,
              kind: 'intervention',
              intervention: draft.intervention,
              // An edited intervention keeps its slot; a new one takes the first free.
              slot: existing?.kind === 'intervention' ? existing.slot : (firstFreeSlot(state) ?? 0),
            }
          : { ...base, kind: 'needs_info', question: draft.question.trim() };
      const what =
        plan.kind === 'intervention'
          ? interventionOption(plan.intervention).label
          : `More information needed: ${plan.question}`;
      return {
        ok: true,
        state: withEvent(
          { ...state, plans: { ...state.plans, [account.id]: plan } },
          ctx,
          account.id,
          `Plan ${existing ? 'changed' : 'saved'}: ${what}. Owner ${plan.owner}, follow-up ${readableDate(plan.followUpDate)}`,
        ),
      };
    }

    case 'removePlan': {
      if (!state.plans[account.id]) return { ok: true, state };
      const { [account.id]: _removed, ...plans } = state.plans;
      return { ok: true, state: withEvent({ ...state, plans }, ctx, account.id, 'Plan removed') };
    }

    case 'ownerUpdate': {
      const plan = state.plans[account.id];
      if (!plan) return fail({ account: 'There is no plan to update on this account.' });
      const updated: Plan = { ...plan, status: command.status, ownerNote: command.ownerNote.trim() };
      const verb = { open: 'reopened', done: 'marked as followed through', blocked: 'marked as blocked' }[
        command.status
      ];
      return {
        ok: true,
        state: withEvent(
          { ...state, plans: { ...state.plans, [account.id]: updated } },
          ctx,
          account.id,
          `Plan ${verb} by ${plan.owner} (simulated account owner)${
            updated.ownerNote ? `: ${updated.ownerNote}` : ''
          }`,
        ),
      };
    }

    case 'addHypothesis': {
      const text = command.hypothesis.text.trim();
      if (!text) return fail({ text: 'Write the hypothesis before saving it.' });
      const hypothesis: Hypothesis = { ...command.hypothesis, text, id: ctx.newId() };
      const list = [...(state.hypotheses[account.id] ?? []), hypothesis];
      return {
        ok: true,
        state: withEvent(
          { ...state, hypotheses: { ...state.hypotheses, [account.id]: list } },
          ctx,
          account.id,
          `Hypothesis added (${hypothesis.source === 'ai' ? 'AI draft kept by manager' : 'manager'}): ${text}`,
        ),
      };
    }

    case 'removeHypothesis': {
      const list = (state.hypotheses[account.id] ?? []).filter((h) => h.id !== command.hypothesisId);
      return {
        ok: true,
        state: withEvent(
          { ...state, hypotheses: { ...state.hypotheses, [account.id]: list } },
          ctx,
          account.id,
          'Hypothesis discarded',
        ),
      };
    }
  }
};

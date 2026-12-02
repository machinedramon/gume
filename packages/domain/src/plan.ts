import { daysBetween, isIsoDate, readableDate } from './dates';
import { assessAttention } from './rules';
import type {
  Account,
  Attention,
  ConcernCategory,
  InterventionType,
  Plan,
  PlanDraft,
  WorkbenchState,
} from './types';

export interface InterventionOption {
  type: InterventionType;
  label: string;
  /** The kind of problem this intervention is meant for. */
  addresses: ConcernCategory;
  description: string;
}

export const INTERVENTIONS: readonly InterventionOption[] = [
  {
    type: 'escalate_issue',
    label: 'Escalate the support issue',
    addresses: 'support',
    description: 'Get an owner and a resolution date for the open issue, and tell the sponsor.',
  },
  {
    type: 'adoption_recovery',
    label: 'Run an adoption recovery session',
    addresses: 'adoption',
    description: 'Review usage with the customer team and agree the steps to bring users back.',
  },
  {
    type: 'sponsor_outreach',
    label: 'Re-establish the sponsor relationship',
    addresses: 'relationship',
    description: 'Reach the sponsor, or find a new one, through an executive contact.',
  },
  {
    type: 'commercial_review',
    label: 'Support the budget approval',
    addresses: 'commercial',
    description: 'Give the sponsor the business case they need to get the renewal approved.',
  },
];

export const interventionOption = (type: InterventionType): InterventionOption =>
  INTERVENTIONS.find((i) => i.type === type)!;

/** Interventions whose purpose matches a concern currently observed. */
export const fittingInterventions = (attention: Attention): InterventionType[] => {
  const categories = new Set(attention.concerns.map((c) => c.category));
  return INTERVENTIONS.filter((i) => categories.has(i.addresses)).map((i) => i.type);
};

/** Interventions that hold one of the manager's weekly slots. */
export const committedInterventions = (state: WorkbenchState): Plan[] =>
  Object.values(state.plans).filter((p) => p.kind === 'intervention');

/** The lowest-numbered weekly intervention nobody holds yet, or null. */
export const firstFreeSlot = (state: WorkbenchState): number | null => {
  const taken = new Set(
    committedInterventions(state).map((p) => (p.kind === 'intervention' ? p.slot : -1)),
  );
  for (let slot = 0; slot < state.weeklyCapacity; slot += 1) {
    if (!taken.has(slot)) return slot;
  }
  return null;
};

export const slotsRemaining = (state: WorkbenchState): number =>
  Math.max(0, state.weeklyCapacity - committedInterventions(state).length);

const listNames = (names: string[]): string =>
  names.length <= 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/** "Both interventions", "All 3 interventions", "The one intervention". */
export const capacityPhrase = (capacity: number): string =>
  capacity === 1 ? 'The one intervention' : capacity === 2 ? 'Both interventions' : `All ${capacity} interventions`;

export type PlanField = 'intervention' | 'question' | 'owner' | 'followUpDate';

export interface PlanValidation {
  /** Blocking problems, keyed by the field that must change. */
  errors: Partial<Record<PlanField, string>>;
  /** Non-blocking: the plan can be saved, but the manager should look again. */
  warnings: string[];
}

export const emptyDraft = (account: Account): PlanDraft => ({
  kind: 'intervention',
  intervention: '',
  question: '',
  owner: account.accountOwner,
  followUpDate: '',
  note: '',
});

export const draftFromPlan = (plan: Plan): PlanDraft => ({
  kind: plan.kind,
  intervention: plan.kind === 'intervention' ? plan.intervention : '',
  question: plan.kind === 'needs_info' ? plan.question : '',
  owner: plan.owner,
  followUpDate: plan.followUpDate,
  note: plan.note,
});

/**
 * Check a draft against the account it is for.
 *
 * Errors mean the plan is incomplete or impossible and cannot be saved.
 * Warnings mean the plan is allowed but does not line up with the evidence;
 * the manager may know something the signals do not, so they are not blocked.
 */
export const validatePlan = (
  draft: PlanDraft,
  account: Account,
  state: WorkbenchState,
): PlanValidation => {
  const errors: PlanValidation['errors'] = {};
  const warnings: string[] = [];
  const attention = assessAttention(account, state.sampleDay);
  const existing = state.plans[account.id];

  if (draft.kind === 'intervention') {
    if (!draft.intervention) {
      errors.intervention = 'Choose an intervention, or record that more information is needed.';
    } else {
      const option = interventionOption(draft.intervention);
      const fits = fittingInterventions(attention).includes(draft.intervention);
      if (attention.concerns.length === 0) {
        warnings.push(
          'No risk signal is observed on this account, so this intervention is not backed by evidence.',
        );
      } else if (!fits) {
        warnings.push(
          `"${option.label}" is meant for a ${option.addresses} problem. The signals on this account point to: ${[
            ...new Set(attention.concerns.map((c) => c.category)),
          ].join(', ')}.`,
        );
      }
    }
    const alreadyHoldsSlot = existing?.kind === 'intervention';
    if (!alreadyHoldsSlot && slotsRemaining(state) === 0) {
      const held = committedInterventions(state).map(
        (p) => state.accounts.find((acc) => acc.id === p.accountId)?.name ?? p.accountId,
      );
      errors.intervention =
        held.length === 0
          ? 'No interventions are available this week. Raise this week’s limit, or record that more information is needed.'
          : `${capacityPhrase(state.weeklyCapacity)} for this week ${
              state.weeklyCapacity === 1 ? 'is' : 'are'
            } committed (${listNames(held)}). Release one, raise this week’s limit, or record that more information is needed.`;
    }
  } else if (!draft.question.trim()) {
    errors.question = 'Say what needs to be found out.';
  } else if (attention.gaps.length === 0) {
    warnings.push('No reading is missing on this account. Check that an information request is still needed.');
  }

  if (!draft.owner.trim()) {
    errors.owner = 'Name the person who will follow through.';
  }

  if (!draft.followUpDate) {
    errors.followUpDate = 'Set the next follow-up date.';
  } else if (!isIsoDate(draft.followUpDate)) {
    errors.followUpDate = 'Enter a valid date.';
  } else if (daysBetween(state.sampleDay, draft.followUpDate) < 0) {
    errors.followUpDate = `The follow-up cannot be before the sample day (${readableDate(state.sampleDay)}).`;
  } else if (daysBetween(draft.followUpDate, account.renewalDate) < 0) {
    errors.followUpDate = `The follow-up must be on or before the renewal date (${readableDate(account.renewalDate)}).`;
  }

  return { errors, warnings };
};

export const isValid = (validation: PlanValidation): boolean =>
  Object.keys(validation.errors).length === 0;

/**
 * A saved plan is stale when none of the evidence it was based on still
 * holds, for example after the issue it was meant to escalate is resolved.
 */
export const isPlanStale = (plan: Plan, attention: Attention): boolean => {
  if (plan.status === 'done' || plan.basedOn.length === 0) return false;
  const current = new Set([
    ...attention.concerns.map((c) => c.ruleId),
    ...attention.gaps.map((g) => g.ruleId),
  ]);
  return !plan.basedOn.some((ruleId) => current.has(ruleId));
};

/** True when the plan answers something the signals currently show. */
export const isEvidenceBacked = (plan: Plan, attention: Attention): boolean =>
  plan.kind === 'intervention'
    ? fittingInterventions(attention).includes(plan.intervention)
    : attention.gaps.length > 0;

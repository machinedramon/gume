import { daysBetween } from './dates';
import { isEvidenceBacked, slotsRemaining } from './plan';
import { assessAttention, THRESHOLDS } from './rules';
import type { Account, Attention, WorkbenchState } from './types';

export interface Candidate {
  account: Account;
  attention: Attention;
  suggested: boolean;
  /** Why this account is, or is not, one of the suggested interventions. */
  rationale: string;
}

const usd = (n: number): string => `$${n.toLocaleString('en-US')}`;

/**
 * Suggest where the open intervention slots could go.
 *
 * The order of the two filters is the whole point:
 *
 *   1. Evidence and timing decide who is a candidate. Only accounts in
 *      "act now" qualify, so a large contract with no observed risk is never
 *      suggested, and an account with missing readings is sent to
 *      "needs information" instead of taking a slot.
 *   2. Contract value only orders the candidates that passed step 1, with the
 *      sooner renewal first when values are equal.
 *
 * This is a sort order the manager can overrule, not a prediction. Its known
 * weakness is that a small account with strong evidence is ranked last; the
 * rationale says so on the account itself.
 */
export const suggestAllocation = (state: WorkbenchState): Candidate[] => {
  const open = slotsRemaining(state);

  const candidates = state.accounts
    .map((account) => ({ account, attention: assessAttention(account, state.sampleDay) }))
    .filter(
      ({ account, attention }) =>
        attention.status === 'act_now' && state.plans[account.id]?.kind !== 'intervention',
    )
    .sort(
      (a, b) =>
        b.account.acvUsd - a.account.acvUsd || a.attention.daysToRenewal - b.attention.daysToRenewal,
    );

  return candidates.map(({ account, attention }, index) => {
    const suggested = index < open;
    const evidence = `${attention.concerns.length} risk signal${
      attention.concerns.length === 1 ? '' : 's'
    } observed`;
    const rationale = suggested
      ? `Suggested: ${evidence}, renewal in ${attention.daysToRenewal} days, ${usd(account.acvUsd)} at renewal.`
      : open === 0
        ? `Not suggested: every intervention for this week is already committed.`
        : `Not suggested: ${evidence}, but ${open} other account${
            open === 1 ? '' : 's'
          } with risk signals carr${open === 1 ? 'ies' : 'y'} more contract value. Overrule this if the evidence here is stronger.`;
    return { account, attention, suggested, rationale };
  });
};

export interface Coverage {
  /** Accounts inside the action window with a risk signal or a missing reading. */
  eligible: number;
  /** Of those, how many have an evidence-backed plan with a timely follow-up. */
  covered: number;
}

/**
 * The proposed success metric: accounts with a timely, evidence-backed plan
 * before renewal.
 *
 * It measures whether the process happened, not whether it worked. A covered
 * account can still churn, and the metric can be inflated by saving weak
 * plans, so it should be read next to renewal outcomes, never instead of them.
 */
export const coverage = (state: WorkbenchState): Coverage => {
  let eligible = 0;
  let covered = 0;
  for (const account of state.accounts) {
    const attention = assessAttention(account, state.sampleDay);
    const needsAttention = attention.concerns.length > 0 || attention.gaps.length > 0;
    if (!needsAttention || attention.daysToRenewal > THRESHOLDS.actionWindowDays) continue;
    eligible += 1;
    const plan = state.plans[account.id];
    if (
      plan &&
      isEvidenceBacked(plan, attention) &&
      daysBetween(plan.followUpDate, account.renewalDate) >= 0
    ) {
      covered += 1;
    }
  }
  return { eligible, covered };
};

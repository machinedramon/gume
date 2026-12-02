import { renderFacts } from './prompt';
import type { AccountFacts, HypothesisDraft } from './schema';

export const MAX_HYPOTHESES = 3;
const MAX_TEXT = 280;

export type DropReason = 'no_basis' | 'rests_on_unknown' | 'invented_number' | 'too_long' | 'duplicate';

export interface GroundingResult {
  kept: HypothesisDraft[];
  dropped: Array<{ draft: HypothesisDraft; reason: DropReason }>;
}

const numbersIn = (text: string): string[] =>
  (text.replace(/(\d),(\d{3})/g, '$1$2').match(/\d+(?:\.\d+)?/g) ?? []).map((n) => String(Number(n)));

/**
 * Check model output against the facts it was given, in code.
 *
 * The prompt asks the model to stay within the readings; this function is
 * what enforces it. A draft is dropped when:
 *
 *   - it names no reading it rests on;
 *   - every reading it names is unknown, so nothing observed supports it;
 *   - it contains a number that does not appear in the account's facts;
 *   - it is too long to be one sentence, or repeats an earlier draft.
 *
 * The checks are deliberately mechanical. They cannot tell whether a
 * hypothesis is plausible, only that it does not cite what is not there.
 */
export const groundHypotheses = (account: AccountFacts, drafts: HypothesisDraft[]): GroundingResult => {
  const allowed = new Set(numbersIn(renderFacts(account)));
  const kept: HypothesisDraft[] = [];
  const dropped: GroundingResult['dropped'] = [];
  const seen = new Set<string>();

  for (const raw of drafts) {
    const draft: HypothesisDraft = {
      text: raw.text.trim(),
      check: raw.check.trim(),
      basedOn: [...new Set(raw.basedOn)],
    };
    const drop = (reason: DropReason) => dropped.push({ draft, reason });

    if (draft.basedOn.length === 0 || draft.text === '') {
      drop('no_basis');
    } else if (draft.basedOn.every((key) => account.signals[key].kind === 'unknown')) {
      drop('rests_on_unknown');
    } else if (numbersIn(`${draft.text} ${draft.check}`).some((n) => !allowed.has(n))) {
      drop('invented_number');
    } else if (draft.text.length > MAX_TEXT || draft.check.length > MAX_TEXT) {
      drop('too_long');
    } else if (seen.has(draft.text.toLowerCase())) {
      drop('duplicate');
    } else if (kept.length < MAX_HYPOTHESES) {
      seen.add(draft.text.toLowerCase());
      kept.push(draft);
    }
  }
  return { kept, dropped };
};

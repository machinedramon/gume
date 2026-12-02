import { daysBetween, type IsoDate } from './dates';
import type {
  Account,
  Attention,
  AttentionStatus,
  Concern,
  ConcernCategory,
  Gap,
  SignalKey,
} from './types';

/**
 * Thresholds are product assumptions, not findings. They live here, in one
 * place, so a reviewer can tell a deliberate choice from an accident.
 */
export const THRESHOLDS = {
  /** Adoption strictly below this is treated as low. */
  lowAdoptionPct: 40,
  /** A fall of at least this many percentage points is treated as a drop. */
  adoptionDropPoints: 20,
  /** A renewal this many days away or fewer is inside the action window. */
  actionWindowDays: 30,
  /** The starting value for a week's interventions. The manager can change it. */
  weeklyInterventions: 2,
  /** The most interventions one week can be set to. */
  maxWeeklyInterventions: 4,
} as const;

/* ── Concern rules: each fires only on something that was observed ──────── */

export interface ConcernRule {
  id: string;
  signal: SignalKey;
  category: ConcernCategory;
  /** The rule in one sentence, shown in the app and in the README. */
  description: string;
  /** Returns the evidence statement when the rule matches, otherwise null. */
  evaluate(account: Account): string | null;
}

export const CONCERN_RULES: readonly ConcernRule[] = [
  {
    id: 'support.critical-open',
    signal: 'support',
    category: 'support',
    description: 'A critical support issue is open.',
    evaluate: ({ signals: { support } }) =>
      support.kind === 'known' &&
      support.value.state === 'open' &&
      support.value.severity === 'critical'
        ? 'A critical support issue is open'
        : null,
  },
  {
    id: 'support.standard-open',
    signal: 'support',
    category: 'support',
    description: 'A non-critical support issue is open.',
    evaluate: ({ signals: { support } }) =>
      support.kind === 'known' &&
      support.value.state === 'open' &&
      support.value.severity !== 'critical'
        ? 'A support issue is open'
        : null,
  },
  {
    id: 'adoption.dropped',
    signal: 'adoption',
    category: 'adoption',
    description: `Adoption fell by ${THRESHOLDS.adoptionDropPoints} percentage points or more since the previous reading.`,
    evaluate: ({ signals: { adoption } }) => {
      if (adoption.kind !== 'known') return null;
      const { currentPct, previousPct } = adoption.value;
      if (previousPct === undefined) return null;
      return previousPct - currentPct >= THRESHOLDS.adoptionDropPoints
        ? `Adoption fell from ${previousPct}% to ${currentPct}%`
        : null;
    },
  },
  {
    id: 'adoption.low',
    signal: 'adoption',
    category: 'adoption',
    description: `Adoption is below ${THRESHOLDS.lowAdoptionPct}%.`,
    evaluate: ({ signals: { adoption } }) =>
      adoption.kind === 'known' && adoption.value.currentPct < THRESHOLDS.lowAdoptionPct
        ? `Adoption is ${adoption.value.currentPct}%, below the ${THRESHOLDS.lowAdoptionPct}% line`
        : null,
  },
  {
    id: 'sponsor.unreachable',
    signal: 'sponsor',
    category: 'relationship',
    description: 'The sponsor cannot be reached.',
    evaluate: ({ signals: { sponsor } }) =>
      sponsor.kind === 'known' && sponsor.value.stance === 'unreachable'
        ? 'The sponsor is unreachable'
        : null,
  },
  {
    id: 'sponsor.negative',
    signal: 'sponsor',
    category: 'relationship',
    description: 'The sponsor has expressed negative sentiment.',
    evaluate: ({ signals: { sponsor } }) =>
      sponsor.kind === 'known' && sponsor.value.stance === 'negative'
        ? 'The sponsor is negative about the product'
        : null,
  },
  {
    id: 'budget.pending',
    signal: 'budget',
    category: 'commercial',
    description: 'Budget approval for the renewal is still pending.',
    evaluate: ({ signals: { budget } }) =>
      budget.kind === 'known' && budget.value.state === 'approval_pending'
        ? 'Budget approval is pending'
        : null,
  },
];

/* ── Gap rules: a missing reading is reported as missing, nothing more ──── */

const GAP_LABELS: Record<SignalKey, string> = {
  adoption: 'Adoption is unknown',
  support: 'Support status is unknown',
  sponsor: 'Sponsor sentiment is unknown',
  budget: 'Budget status is unknown',
};

export const SIGNAL_KEYS: readonly SignalKey[] = ['adoption', 'support', 'sponsor', 'budget'];

export const findConcerns = (account: Account): Concern[] =>
  CONCERN_RULES.flatMap((rule) => {
    const statement = rule.evaluate(account);
    return statement
      ? [{ ruleId: rule.id, signal: rule.signal, category: rule.category, statement }]
      : [];
  });

export const findGaps = (account: Account): Gap[] =>
  SIGNAL_KEYS.flatMap((signal) => {
    const reading = account.signals[signal];
    return reading.kind === 'unknown'
      ? [
          {
            ruleId: `${signal}.unknown`,
            signal,
            statement: `${GAP_LABELS[signal]}: ${reading.reason}`,
          },
        ]
      : [];
  });

/* ── Attention status ───────────────────────────────────────────────────── */

export const ATTENTION_RULES: ReadonlyArray<{ status: AttentionStatus; description: string }> = [
  {
    status: 'act_now',
    description: `At least one risk signal is observed and the renewal is ${THRESHOLDS.actionWindowDays} days away or fewer.`,
  },
  {
    status: 'watch',
    description: `At least one risk signal is observed, but the renewal is more than ${THRESHOLDS.actionWindowDays} days away.`,
  },
  {
    status: 'needs_info',
    description:
      'No risk signal is observed, but at least one reading is missing, so the account cannot be called healthy.',
  },
  {
    status: 'on_track',
    description: 'Every reading is available and none of them matches a risk rule.',
  },
];

const renewalPhrase = (days: number): string => {
  if (days < 0) return `Renewal date passed ${-days} day${days === -1 ? '' : 's'} ago`;
  if (days === 0) return 'Renews today';
  return `Renews in ${days} day${days === 1 ? '' : 's'}`;
};

/**
 * Derive where an account stands from its signals and the renewal date.
 *
 * The status is a label produced by explicit rules. It is not a score and it
 * does not predict churn. Contract value is deliberately absent from this
 * function: how much an account is worth says nothing about whether it is at
 * risk.
 */
export const assessAttention = (account: Account, sampleDay: IsoDate): Attention => {
  const daysToRenewal = daysBetween(sampleDay, account.renewalDate);
  const concerns = findConcerns(account);
  const gaps = findGaps(account);
  const insideWindow = daysToRenewal <= THRESHOLDS.actionWindowDays;
  const window = `${renewalPhrase(daysToRenewal)}, ${
    insideWindow ? 'inside' : 'outside'
  } the ${THRESHOLDS.actionWindowDays}-day action window`;

  let status: AttentionStatus;
  let reasons: string[];

  if (concerns.length > 0) {
    status = insideWindow ? 'act_now' : 'watch';
    reasons = [...concerns.map((c) => c.statement), window, ...gaps.map((g) => g.statement)];
  } else if (gaps.length > 0) {
    status = 'needs_info';
    reasons = [
      ...gaps.map((g) => g.statement),
      'No risk signal is observed, but a missing reading is not a healthy reading',
      renewalPhrase(daysToRenewal),
    ];
  } else {
    status = 'on_track';
    reasons = ['No risk signal is observed and no reading is missing', renewalPhrase(daysToRenewal)];
  }

  return { status, daysToRenewal, concerns, gaps, reasons };
};

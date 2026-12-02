import type { IsoDate } from './dates';
import type { Observed } from './observed';

/* ── Signals: what was observed ─────────────────────────────────────────── */

export type SignalKey = 'adoption' | 'support' | 'sponsor' | 'budget';

/** Weekly active licensed users, as a percentage of licensed seats. */
export interface AdoptionReading {
  currentPct: number;
  /** The reading before the current one, when there is one. */
  previousPct?: number;
}

export interface SupportReading {
  state: 'none' | 'open' | 'resolved';
  severity?: 'critical' | 'standard';
  summary?: string;
}

export interface SponsorReading {
  stance: 'positive' | 'neutral' | 'negative' | 'unreachable';
  note?: string;
}

export interface BudgetReading {
  /** `no_blocker_reported` is absence of a report, not confirmation of budget. */
  state: 'no_blocker_reported' | 'approval_pending' | 'approved';
}

export interface Signals {
  adoption: Observed<AdoptionReading>;
  support: Observed<SupportReading>;
  sponsor: Observed<SponsorReading>;
  budget: Observed<BudgetReading>;
}

export interface Account {
  id: string;
  name: string;
  /** Annual contract value in whole US dollars. */
  acvUsd: number;
  renewalDate: IsoDate;
  /** The person who follows through on a plan (simulated in this prototype). */
  accountOwner: string;
  signals: Signals;
}

/* ── Derived from signals by named rules ────────────────────────────────── */

export type ConcernCategory = 'support' | 'adoption' | 'relationship' | 'commercial';

/** A risk signal: a rule matched something that was actually observed. */
export interface Concern {
  ruleId: string;
  signal: SignalKey;
  category: ConcernCategory;
  statement: string;
}

/** A gap: a reading that is missing. Never treated as a risk or as a zero. */
export interface Gap {
  ruleId: string;
  signal: SignalKey;
  statement: string;
}

export type AttentionStatus = 'act_now' | 'needs_info' | 'watch' | 'on_track';

export interface Attention {
  status: AttentionStatus;
  daysToRenewal: number;
  concerns: Concern[];
  gaps: Gap[];
  /** Plain-language reasons, in the order a reader needs them. */
  reasons: string[];
}

/* ── Hypotheses: an interpretation, never evidence ──────────────────────── */

export interface Hypothesis {
  id: string;
  text: string;
  /** Who proposed it. AI drafts stay labelled after the manager keeps them. */
  source: 'manager' | 'ai';
  /** Signals the author says this reading rests on. */
  basedOn: SignalKey[];
  /** What observation would confirm or rule it out. */
  check?: string;
}

/* ── Plans: what was agreed ─────────────────────────────────────────────── */

export type InterventionType =
  | 'escalate_issue'
  | 'adoption_recovery'
  | 'sponsor_outreach'
  | 'commercial_review';

export type PlanStatus = 'open' | 'done' | 'blocked';

interface PlanBase {
  id: string;
  accountId: string;
  owner: string;
  followUpDate: IsoDate;
  note: string;
  status: PlanStatus;
  /** Written by the account owner when they follow through (simulated). */
  ownerNote: string;
  createdOn: IsoDate;
  /** Rule ids that were matching when the plan was saved. */
  basedOn: string[];
}

export interface InterventionPlan extends PlanBase {
  kind: 'intervention';
  intervention: InterventionType;
  /** Which of the manager's weekly interventions this plan holds, from 0. */
  slot: number;
}

export interface InfoRequestPlan extends PlanBase {
  kind: 'needs_info';
  /** What needs to be found out before an intervention can be chosen. */
  question: string;
}

export type Plan = InterventionPlan | InfoRequestPlan;

/** What the plan form submits. Every field may be empty; validation decides. */
export interface PlanDraft {
  kind: 'intervention' | 'needs_info';
  intervention: InterventionType | '';
  question: string;
  owner: string;
  followUpDate: string;
  note: string;
}

/* ── Activity and state ─────────────────────────────────────────────────── */

export interface ActivityEvent {
  id: string;
  accountId: string;
  /** ISO timestamp of when the change was recorded. */
  at: string;
  summary: string;
  /** Present only when the change moved the account to another status. */
  statusChange?: { from: AttentionStatus; to: AttentionStatus };
}

export interface WorkbenchState {
  schemaVersion: number;
  /** The fixed "today" all renewal distances are measured from. */
  sampleDay: IsoDate;
  /**
   * How many accounts the manager can personally intervene with this week.
   * It is a fact about one week, so it is data the manager sets, not a rule.
   */
  weeklyCapacity: number;
  accounts: Account[];
  plans: Record<string, Plan>;
  hypotheses: Record<string, Hypothesis[]>;
  events: ActivityEvent[];
}

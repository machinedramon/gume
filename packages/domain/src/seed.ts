import { addDays, type IsoDate } from './dates';
import { known, unknown } from './observed';
import { THRESHOLDS } from './rules';
import type { Account, WorkbenchState } from './types';

export const SCHEMA_VERSION = 3;

/**
 * The fixed "today" of the sample. Renewal distances in the brief are relative
 * to a sample day, so the prototype pins one instead of reading the clock:
 * a reviewer who opens the app a week later sees the same six situations.
 */
export const SAMPLE_DAY: IsoDate = '2026-12-02';

const account = (
  id: string,
  name: string,
  acvUsd: number,
  daysToRenewal: number,
  accountOwner: string,
  signals: Account['signals'],
): Account => ({
  id,
  name,
  acvUsd,
  renewalDate: addDays(SAMPLE_DAY, daysToRenewal),
  accountOwner,
  signals,
});

const noBudgetBlocker = known({ state: 'no_blocker_reported' as const });

/** The six starting cases from the brief. Synthetic data only. */
export const seedAccounts = (): Account[] => [
  account('atlas', 'Atlas', 100_000, 45, 'Priya Nair', {
    adoption: known({ currentPct: 85 }),
    support: known({ state: 'none' }),
    sponsor: known({ stance: 'positive' }),
    budget: noBudgetBlocker,
  }),
  account('beacon', 'Beacon', 18_000, 14, 'Tom Okafor', {
    adoption: known({ currentPct: 20, previousPct: 70 }),
    support: known({ state: 'none' }),
    sponsor: known({ stance: 'unreachable', note: 'No reply to the last three messages.' }),
    budget: noBudgetBlocker,
  }),
  account('cove', 'Cove', 80_000, 21, 'Priya Nair', {
    adoption: known({ currentPct: 80 }),
    support: known({
      state: 'open',
      severity: 'critical',
      summary: 'Nightly export fails for the finance team.',
    }),
    sponsor: known({ stance: 'positive' }),
    budget: noBudgetBlocker,
  }),
  account('drift', 'Drift', 40_000, 30, 'Lena Marsh', {
    adoption: unknown('usage reporting failed'),
    support: known({ state: 'none' }),
    sponsor: unknown('no recent contact on record'),
    budget: noBudgetBlocker,
  }),
  account('ember', 'Ember', 55_000, 7, 'Tom Okafor', {
    adoption: known({ currentPct: 35 }),
    support: known({ state: 'none' }),
    sponsor: known({ stance: 'neutral', note: 'Says budget approval is pending.' }),
    budget: known({ state: 'approval_pending' }),
  }),
  account('field', 'Field', 25_000, 60, 'Lena Marsh', {
    adoption: known({ currentPct: 65 }),
    support: known({
      state: 'resolved',
      severity: 'standard',
      summary: 'Single sign-on error, fixed last month.',
    }),
    sponsor: known({ stance: 'positive' }),
    budget: noBudgetBlocker,
  }),
];

export const seedState = (): WorkbenchState => ({
  schemaVersion: SCHEMA_VERSION,
  sampleDay: SAMPLE_DAY,
  weeklyCapacity: THRESHOLDS.weeklyInterventions,
  accounts: seedAccounts(),
  plans: {},
  hypotheses: {},
  events: [],
});

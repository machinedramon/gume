import { describe, expect, it } from 'vitest';
import {
  addDays,
  apply,
  assessAttention,
  coverage,
  isIsoDate,
  isPlanStale,
  known,
  SAMPLE_DAY,
  seedState,
  slotsRemaining,
  suggestAllocation,
  unknown,
  validatePlan,
  type Account,
  type Command,
  type PlanDraft,
  type WorkbenchState,
} from '../src';

let counter = 0;
const ctx = { now: () => '2026-12-02T09:00:00.000Z', newId: () => `id-${++counter}` };

const run = (state: WorkbenchState, command: Command): WorkbenchState => {
  const result = apply(state, command, ctx);
  if (!result.ok) throw new Error(`command rejected: ${JSON.stringify(result.errors)}`);
  return result.state;
};

const get = (state: WorkbenchState, id: string): Account => state.accounts.find((a) => a.id === id)!;
const statusOf = (state: WorkbenchState, id: string) =>
  assessAttention(get(state, id), state.sampleDay).status;

const draft = (over: Partial<PlanDraft> = {}): PlanDraft => ({
  kind: 'intervention',
  intervention: 'escalate_issue',
  question: '',
  owner: 'Priya Nair',
  followUpDate: addDays(SAMPLE_DAY, 3),
  note: '',
  ...over,
});

/** A healthy account whose fields each test overrides. */
const healthy = (over: Partial<Account> = {}): Account => ({
  ...get(seedState(), 'atlas'),
  id: 'test',
  name: 'Test',
  renewalDate: addDays(SAMPLE_DAY, 20),
  ...over,
});

describe('seeded cases', () => {
  const state = seedState();

  it('gives each of the six accounts the status its evidence supports', () => {
    expect(Object.fromEntries(state.accounts.map((a) => [a.id, statusOf(state, a.id)]))).toEqual({
      atlas: 'on_track',
      beacon: 'act_now',
      cove: 'act_now',
      drift: 'needs_info',
      ember: 'act_now',
      field: 'on_track',
    });
  });

  it('does not treat the largest contract as at risk', () => {
    const atlas = assessAttention(get(state, 'atlas'), state.sampleDay);
    expect(atlas.concerns).toEqual([]);
    expect(suggestAllocation(state).map((c) => c.account.id)).not.toContain('atlas');
  });

  it('suggests two accounts from those with evidence, not the two largest contracts', () => {
    const suggested = suggestAllocation(state).filter((c) => c.suggested).map((c) => c.account.id);
    expect(suggested).toEqual(['cove', 'ember']);
    const twoLargest = [...state.accounts].sort((a, b) => b.acvUsd - a.acvUsd).slice(0, 2).map((a) => a.id);
    expect(twoLargest).toEqual(['atlas', 'cove']);
  });

  it('keeps Beacon visible as a candidate and explains why it is not suggested', () => {
    const beacon = suggestAllocation(state).find((c) => c.account.id === 'beacon')!;
    expect(beacon.suggested).toBe(false);
    expect(beacon.rationale).toMatch(/Overrule/);
  });
});

describe('missing usage', () => {
  const state = seedState();

  it('reports unknown adoption as a gap, never as a low-adoption concern', () => {
    const drift = assessAttention(get(state, 'drift'), state.sampleDay);
    expect(drift.status).toBe('needs_info');
    expect(drift.concerns).toEqual([]);
    expect(drift.gaps.map((g) => g.signal)).toEqual(['adoption', 'sponsor']);
  });

  it('treats a real 0% reading differently from an unknown one', () => {
    const zero = healthy({ signals: { ...healthy().signals, adoption: known({ currentPct: 0 }) } });
    const missing = healthy({ signals: { ...healthy().signals, adoption: unknown('reporting failed') } });
    expect(assessAttention(zero, SAMPLE_DAY).status).toBe('act_now');
    expect(assessAttention(missing, SAMPLE_DAY).status).toBe('needs_info');
  });

  it('does not let a missing reading hide an observed risk', () => {
    const account = healthy({
      signals: {
        ...healthy().signals,
        adoption: unknown('reporting failed'),
        sponsor: known({ stance: 'unreachable' }),
      },
    });
    const attention = assessAttention(account, SAMPLE_DAY);
    expect(attention.status).toBe('act_now');
    expect(attention.gaps).toHaveLength(1);
  });
});

describe('conflicting signals', () => {
  it('keeps Cove in act now even though adoption and sponsor are healthy', () => {
    const state = seedState();
    const cove = assessAttention(get(state, 'cove'), state.sampleDay);
    expect(cove.status).toBe('act_now');
    expect(cove.concerns.map((c) => c.ruleId)).toEqual(['support.critical-open']);
  });
});

describe('rule boundaries', () => {
  const withAdoption = (currentPct: number, previousPct?: number) =>
    assessAttention(
      healthy({ signals: { ...healthy().signals, adoption: known({ currentPct, previousPct }) } }),
      SAMPLE_DAY,
    ).concerns.map((c) => c.ruleId);

  it('low adoption: 39% matches, 40% does not', () => {
    expect(withAdoption(39)).toEqual(['adoption.low']);
    expect(withAdoption(40)).toEqual([]);
  });

  it('adoption drop: 20 points matches, 19 does not', () => {
    expect(withAdoption(60, 80)).toEqual(['adoption.dropped']);
    expect(withAdoption(61, 80)).toEqual([]);
  });

  it('action window: 30 days is inside, 31 is outside', () => {
    const risky = (days: number) =>
      assessAttention(
        healthy({
          renewalDate: addDays(SAMPLE_DAY, days),
          signals: { ...healthy().signals, sponsor: known({ stance: 'negative' }) },
        }),
        SAMPLE_DAY,
      ).status;
    expect(risky(30)).toBe('act_now');
    expect(risky(31)).toBe('watch');
  });

  it('a resolved issue is not a concern', () => {
    const state = seedState();
    expect(assessAttention(get(state, 'field'), state.sampleDay).concerns).toEqual([]);
  });

  it('rejects impossible calendar dates', () => {
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('2026-12-05')).toBe(true);
  });
});

describe('incomplete and invalid plans', () => {
  const state = seedState();
  const cove = get(state, 'cove');

  it('requires an intervention, an owner and a follow-up date', () => {
    const { errors } = validatePlan(draft({ intervention: '', owner: ' ', followUpDate: '' }), cove, state);
    expect(Object.keys(errors).sort()).toEqual(['followUpDate', 'intervention', 'owner']);
  });

  it('requires the question when more information is needed', () => {
    const { errors } = validatePlan(draft({ kind: 'needs_info', question: '' }), get(state, 'drift'), state);
    expect(errors.question).toBeDefined();
  });

  it('accepts a follow-up on the renewal date and rejects the day after', () => {
    expect(validatePlan(draft({ followUpDate: cove.renewalDate }), cove, state).errors).toEqual({});
    expect(
      validatePlan(draft({ followUpDate: addDays(cove.renewalDate, 1) }), cove, state).errors.followUpDate,
    ).toMatch(/renewal date/);
  });

  it('accepts a follow-up on the sample day and rejects the day before', () => {
    expect(validatePlan(draft({ followUpDate: SAMPLE_DAY }), cove, state).errors).toEqual({});
    expect(
      validatePlan(draft({ followUpDate: addDays(SAMPLE_DAY, -1) }), cove, state).errors.followUpDate,
    ).toMatch(/sample day/);
  });

  it('does not save a rejected plan', () => {
    const result = apply(state, { type: 'savePlan', accountId: 'cove', draft: draft({ owner: '' }) }, ctx);
    expect(result.ok).toBe(false);
  });

  it('warns, without blocking, when the intervention does not fit the problem', () => {
    const { errors, warnings } = validatePlan(draft({ intervention: 'adoption_recovery' }), cove, state);
    expect(errors).toEqual({});
    expect(warnings[0]).toMatch(/adoption problem/);
  });

  it('warns when an intervention is planned for an account with no risk signal', () => {
    const { warnings } = validatePlan(draft(), get(state, 'atlas'), state);
    expect(warnings[0]).toMatch(/not backed by evidence/);
  });
});

describe('two interventions a week', () => {
  const two = (): WorkbenchState => {
    let state = seedState();
    state = run(state, { type: 'savePlan', accountId: 'cove', draft: draft() });
    return run(state, {
      type: 'savePlan',
      accountId: 'ember',
      draft: draft({ intervention: 'commercial_review', followUpDate: addDays(SAMPLE_DAY, 2) }),
    });
  };

  it('blocks a third intervention and names the two that hold the slots', () => {
    const state = two();
    expect(slotsRemaining(state)).toBe(0);
    const { errors } = validatePlan(draft({ intervention: 'sponsor_outreach' }), get(state, 'beacon'), state);
    expect(errors.intervention).toMatch(/Cove and Ember/);
  });

  it('still allows an information request, which does not use a slot', () => {
    const state = two();
    const { errors } = validatePlan(
      draft({ kind: 'needs_info', question: 'Why did reporting fail?', followUpDate: addDays(SAMPLE_DAY, 2) }),
      get(state, 'drift'),
      state,
    );
    expect(errors).toEqual({});
  });

  it('lets an existing intervention be edited without counting it twice', () => {
    const state = two();
    expect(validatePlan(draft({ note: 'changed' }), get(state, 'cove'), state).errors).toEqual({});
  });

  it('frees the slot when a plan is removed', () => {
    const state = run(two(), { type: 'removePlan', accountId: 'cove' });
    expect(slotsRemaining(state)).toBe(1);
  });

  it('gives each intervention its own slot and reuses a freed one', () => {
    const slotOf = (s: WorkbenchState, id: string) => {
      const plan = s.plans[id]!;
      return plan.kind === 'intervention' ? plan.slot : null;
    };
    let state = two();
    expect([slotOf(state, 'cove'), slotOf(state, 'ember')]).toEqual([0, 1]);
    state = run(state, { type: 'removePlan', accountId: 'cove' });
    state = run(state, { type: 'savePlan', accountId: 'beacon', draft: draft({ intervention: 'sponsor_outreach' }) });
    expect([slotOf(state, 'beacon'), slotOf(state, 'ember')]).toEqual([0, 1]);
    state = run(state, { type: 'savePlan', accountId: 'ember', draft: draft({ intervention: 'commercial_review', followUpDate: addDays(SAMPLE_DAY, 3) }) });
    expect(slotOf(state, 'ember')).toBe(1);
  });
});

describe('this week\'s capacity', () => {
  const cap = (state: WorkbenchState, capacity: number) => apply(state, { type: 'setCapacity', capacity }, ctx);

  it('starts at two and can be raised, which opens a slot and a suggestion', () => {
    const three = cap(seedState(), 3);
    if (!three.ok) throw new Error('rejected');
    expect(slotsRemaining(three.state)).toBe(3);
    expect(suggestAllocation(three.state).filter((c) => c.suggested).map((c) => c.account.id)).toEqual([
      'cove',
      'ember',
      'beacon',
    ]);
  });

  it('cannot be lowered below what is already committed', () => {
    const state = run(seedState(), { type: 'savePlan', accountId: 'cove', draft: draft() });
    const result = cap(state, 0);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.capacity).toMatch(/already committed/);
  });

  it('at zero, refuses an intervention and still takes an information request', () => {
    const zero = cap(seedState(), 0);
    if (!zero.ok) throw new Error('rejected');
    const cove = get(zero.state, 'cove');
    expect(validatePlan(draft(), cove, zero.state).errors.intervention).toMatch(/No interventions are available/);
    expect(
      validatePlan(draft({ kind: 'needs_info', question: 'Who owns the issue?' }), cove, zero.state).errors,
    ).toEqual({});
  });

  it('renumbers slots when lowered, so no plan points at a slot that is gone', () => {
    const raised = cap(seedState(), 3);
    if (!raised.ok) throw new Error('rejected');
    let state = run(raised.state, { type: 'savePlan', accountId: 'cove', draft: draft() });
    state = run(state, {
      type: 'savePlan',
      accountId: 'ember',
      draft: draft({ intervention: 'commercial_review', followUpDate: addDays(SAMPLE_DAY, 2) }),
    });
    state = run(state, { type: 'removePlan', accountId: 'cove' });
    const lowered = cap(state, 1);
    if (!lowered.ok) throw new Error('rejected');
    const ember = lowered.state.plans.ember!;
    expect(ember.kind === 'intervention' && ember.slot).toBe(0);
  });

  it.each([-1, 1.5, 5])('rejects a capacity of %s', (capacity) => {
    expect(cap(seedState(), capacity).ok).toBe(false);
  });
});

describe('an update that changes the attention status', () => {
  const resolve: Command = {
    type: 'updateSignal',
    accountId: 'cove',
    update: { signal: 'support', reading: known({ state: 'resolved', severity: 'critical' }) },
  };

  it('moves Cove from act now to on track when the critical issue is resolved, and records both ends', () => {
    const state = run(seedState(), resolve);
    expect(statusOf(state, 'cove')).toBe('on_track');
    expect(state.events[0]!.statusChange).toEqual({ from: 'act_now', to: 'on_track' });
    expect(state.events[0]!.summary).toBe('Support updated: Open critical issue → Resolved critical issue');
  });

  it('marks the saved plan as stale once its evidence is gone', () => {
    let state = run(seedState(), { type: 'savePlan', accountId: 'cove', draft: draft() });
    const plan = () => state.plans.cove!;
    expect(isPlanStale(plan(), assessAttention(get(state, 'cove'), state.sampleDay))).toBe(false);
    state = run(state, resolve);
    expect(isPlanStale(plan(), assessAttention(get(state, 'cove'), state.sampleDay))).toBe(true);
  });

  it('moves Drift to act now when the recovered reading turns out to be low', () => {
    const state = run(seedState(), {
      type: 'updateSignal',
      accountId: 'drift',
      update: { signal: 'adoption', reading: known({ currentPct: 25 }) },
    });
    expect(statusOf(state, 'drift')).toBe('act_now');
    expect(state.events[0]!.statusChange).toEqual({ from: 'needs_info', to: 'act_now' });
  });

  it('records no status change when the status stays the same', () => {
    const state = run(seedState(), {
      type: 'updateSignal',
      accountId: 'atlas',
      update: { signal: 'adoption', reading: known({ currentPct: 82 }) },
    });
    expect(state.events[0]!.statusChange).toBeUndefined();
  });

  it('uses the previous reading as the comparison point for the drop rule', () => {
    const state = run(seedState(), {
      type: 'updateSignal',
      accountId: 'atlas',
      update: { signal: 'adoption', reading: known({ currentPct: 60 }) },
    });
    const atlas = assessAttention(get(state, 'atlas'), state.sampleDay);
    expect(atlas.concerns.map((c) => c.ruleId)).toEqual(['adoption.dropped']);
    expect(atlas.status).toBe('watch');
  });

  it.each([-1, 101, Number.NaN])('rejects an adoption reading of %s', (currentPct) => {
    const result = apply(
      seedState(),
      { type: 'updateSignal', accountId: 'atlas', update: { signal: 'adoption', reading: known({ currentPct }) } },
      ctx,
    );
    expect(result.ok).toBe(false);
  });
});

describe('hypotheses', () => {
  it('never change the attention status', () => {
    const state = run(seedState(), {
      type: 'addHypothesis',
      accountId: 'atlas',
      hypothesis: { text: 'The champion is about to leave.', source: 'manager', basedOn: ['sponsor'] },
    });
    expect(statusOf(state, 'atlas')).toBe('on_track');
    expect(state.hypotheses.atlas).toHaveLength(1);
  });
});

describe('coverage metric', () => {
  it('counts only accounts in the window that need attention', () => {
    expect(coverage(seedState())).toEqual({ eligible: 4, covered: 0 });
  });

  it('counts a fitting plan and ignores one that does not fit the evidence', () => {
    let state = run(seedState(), { type: 'savePlan', accountId: 'cove', draft: draft() });
    expect(coverage(state).covered).toBe(1);
    state = run(state, {
      type: 'savePlan',
      accountId: 'ember',
      draft: draft({ intervention: 'escalate_issue', followUpDate: addDays(SAMPLE_DAY, 2) }),
    });
    expect(coverage(state).covered).toBe(1);
  });

  it('counts an information request on an account with a missing reading', () => {
    const state = run(seedState(), {
      type: 'savePlan',
      accountId: 'drift',
      draft: draft({ kind: 'needs_info', question: 'Get usage for the last 4 weeks', owner: 'Lena Marsh' }),
    });
    expect(coverage(state)).toEqual({ eligible: 4, covered: 1 });
  });
});

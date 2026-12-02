import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { groundHypotheses } from '../src/grounding';
import { createCache, createRateLimiter } from '../src/limits';
import { createGeminiClient, LlmRateLimitedError, LlmUnavailableError, type LlmClient } from '../src/llm';
import { renderFacts } from '../src/prompt';
import type { AccountFacts, HypothesisDraft } from '../src/schema';

const cove: AccountFacts = {
  name: 'Cove',
  acvUsd: 80_000,
  daysToRenewal: 21,
  signals: {
    adoption: { kind: 'known', value: { currentPct: 80 } },
    support: { kind: 'known', value: { state: 'open', severity: 'critical', summary: 'Nightly export fails.' } },
    sponsor: { kind: 'known', value: { stance: 'positive' } },
    budget: { kind: 'known', value: { state: 'no_blocker_reported' } },
  },
};

const drift: AccountFacts = {
  name: 'Drift',
  acvUsd: 40_000,
  daysToRenewal: 30,
  signals: {
    adoption: { kind: 'unknown', reason: 'usage reporting failed' },
    support: { kind: 'known', value: { state: 'none' } },
    sponsor: { kind: 'unknown', reason: 'no recent contact on record' },
    budget: { kind: 'known', value: { state: 'no_blocker_reported' } },
  },
};

const draft = (over: Partial<HypothesisDraft> = {}): HypothesisDraft => ({
  text: 'The open issue may be blocking a workflow the finance team depends on.',
  basedOn: ['support'],
  check: 'Ask the sponsor which teams are affected by the failed export.',
  ...over,
});

describe('grounding', () => {
  it('keeps a hypothesis that rests on an observed reading', () => {
    expect(groundHypotheses(cove, [draft()]).kept).toHaveLength(1);
  });

  it('drops a hypothesis that names no reading', () => {
    expect(groundHypotheses(cove, [draft({ basedOn: [] })]).dropped[0]!.reason).toBe('no_basis');
  });

  it('drops a hypothesis that rests only on unknown readings', () => {
    const result = groundHypotheses(drift, [
      draft({ text: 'Usage may have fallen sharply.', basedOn: ['adoption'], check: 'Restore reporting.' }),
      draft({ text: 'The sponsor may have left.', basedOn: ['adoption', 'sponsor'], check: 'Call them.' }),
    ]);
    expect(result.kept).toEqual([]);
    expect(result.dropped.map((d) => d.reason)).toEqual(['rests_on_unknown', 'rests_on_unknown']);
  });

  it('keeps a hypothesis that mixes an unknown reading with an observed one', () => {
    const result = groundHypotheses(drift, [
      draft({ text: 'A quiet support queue could mean few people use the product.', basedOn: ['support', 'adoption'] }),
    ]);
    expect(result.kept).toHaveLength(1);
  });

  it('drops a number that is not in the account facts, and allows the ones that are', () => {
    const invented = groundHypotheses(cove, [draft({ text: 'Usage may have dropped to 45% after the outage.' })]);
    expect(invented.dropped[0]!.reason).toBe('invented_number');
    const quoted = groundHypotheses(cove, [
      draft({ text: 'With 80% adoption, the issue could be felt by most users within 21 days.' }),
    ]);
    expect(quoted.kept).toHaveLength(1);
  });

  it('removes duplicates and keeps at most three', () => {
    const drafts = ['a', 'b', 'b', 'c', 'd'].map((t) => draft({ text: `Possibility ${t} may apply.` }));
    const result = groundHypotheses(cove, drafts);
    expect(result.kept).toHaveLength(3);
    expect(result.dropped.map((d) => d.reason)).toEqual(['duplicate']);
  });
});

describe('prompt facts', () => {
  it('spells out an unknown reading and never prints a number for it', () => {
    const facts = renderFacts(drift);
    expect(facts).toContain('adoption: unknown (usage reporting failed)');
    expect(facts).not.toMatch(/adoption: \d/);
  });
});

describe('POST /api/hypotheses', () => {
  const build = (llm: LlmClient | null, max = 5) =>
    createApp({
      llm,
      limiter: createRateLimiter({ max, windowMs: 60_000, dailyMax: 100 }),
      cache: createCache(10),
    });
  const post = (app: ReturnType<typeof build>, body: unknown) =>
    app.request('/api/hypotheses', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('returns only grounded drafts', async () => {
    const llm: LlmClient = { draft: async () => [draft(), draft({ text: 'Invented.', basedOn: [] })] };
    const response = await post(build(llm), { account: cove });
    expect(response.status).toBe(200);
    expect(((await response.json()) as { hypotheses: unknown }).hypotheses).toEqual([draft()]);
  });

  it('answers a repeat request from the cache without calling the model', async () => {
    const llm = { draft: vi.fn(async () => [draft()]) };
    const app = build(llm);
    await post(app, { account: cove });
    const second = await post(app, { account: cove });
    expect(((await second.json()) as { cached: boolean }).cached).toBe(true);
    expect(llm.draft).toHaveBeenCalledTimes(1);
  });

  it('rejects a malformed body', async () => {
    const llm = { draft: vi.fn(async () => []) };
    const response = await post(build(llm), { account: { ...cove, acvUsd: 'a lot' } });
    expect(response.status).toBe(400);
    expect(llm.draft).not.toHaveBeenCalled();
  });

  it('rate limits a caller who keeps asking about different readings', async () => {
    const app = build({ draft: async () => [] }, 2);
    const ask = (days: number) => post(app, { account: { ...cove, daysToRenewal: days } });
    expect((await ask(1)).status).toBe(200);
    expect((await ask(2)).status).toBe(200);
    expect((await ask(3)).status).toBe(429);
  });

  it('answers 503 when no key is configured or the model is down', async () => {
    expect((await post(build(null), { account: cove })).status).toBe(503);
    const down: LlmClient = {
      draft: async () => {
        throw new LlmUnavailableError();
      },
    };
    expect((await post(build(down), { account: cove })).status).toBe(503);
  });
});

describe('Gemini adapter', () => {
  const reply = (body: unknown, status = 200) =>
    (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
  const candidate = (text: string, finishReason = 'STOP') => ({
    candidates: [{ finishReason, content: { parts: [{ text }] } }],
  });

  it('parses a well-formed reply', async () => {
    const client = createGeminiClient('k', ['m'], reply(candidate(JSON.stringify({ hypotheses: [draft()] }))));
    expect(await client.draft(cove)).toEqual([draft()]);
  });

  it('returns nothing when the reply is blocked, cut off or malformed', async () => {
    for (const body of [candidate('{}', 'SAFETY'), candidate('not json'), candidate('{"hypotheses":[{"text":1}]}'), {}]) {
      expect(await createGeminiClient('k', ['m'], reply(body)).draft(cove)).toEqual([]);
    }
  });

  it('falls back to the next model when the first one is overloaded', async () => {
    const calls: string[] = [];
    const fetchImpl = (async (url: string) => {
      calls.push(url);
      return calls.length === 1
        ? new Response('{}', { status: 503 })
        : new Response(JSON.stringify(candidate(JSON.stringify({ hypotheses: [draft()] }))));
    }) as unknown as typeof fetch;
    expect(await createGeminiClient('k', ['first', 'second'], fetchImpl).draft(cove)).toEqual([draft()]);
    expect(calls.map((u) => u.split('/models/')[1])).toEqual(['first:generateContent', 'second:generateContent']);
  });

  it('maps quota and server errors to typed errors', async () => {
    await expect(createGeminiClient('k', ['m'], reply({}, 429)).draft(cove)).rejects.toBeInstanceOf(LlmRateLimitedError);
    await expect(createGeminiClient('k', ['m'], reply({}, 500)).draft(cove)).rejects.toBeInstanceOf(LlmUnavailableError);
  });
});

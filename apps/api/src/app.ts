import { createHash } from 'node:crypto';
import { Hono } from 'hono';
import { groundHypotheses } from './grounding';
import type { Cache, RateLimiter } from './limits';
import { LlmRateLimitedError, LlmUnavailableError, type LlmClient } from './llm';
import { requestSchema, type HypothesisDraft } from './schema';

export interface AppDeps {
  /** Null when no model key is configured: the endpoint then answers 503. */
  llm: LlmClient | null;
  limiter: RateLimiter;
  cache: Cache<HypothesisDraft[]>;
}

const clientIp = (forwardedFor: string | undefined): string =>
  forwardedFor?.split(',')[0]?.trim() || 'local';

/**
 * The whole API: one health check and one endpoint. It keeps no account data;
 * it receives the readings, asks the model for drafts, filters them against
 * those same readings and returns what survives.
 */
export const createApp = ({ llm, limiter, cache }: AppDeps) => {
  const app = new Hono();

  app.get('/api/health', (c) => c.json({ ok: true, assistant: llm !== null }));

  app.post('/api/hypotheses', async (c) => {
    if (!llm) return c.json({ error: 'assistant_not_configured' }, 503);

    const body = await c.req.json().catch(() => null);
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) return c.json({ error: 'invalid_request' }, 400);
    const { account } = parsed.data;

    // Identical readings give an identical answer, so repeat views cost nothing.
    const key = createHash('sha256').update(JSON.stringify(account)).digest('hex');
    const cached = cache.get(key);
    if (cached) return c.json({ hypotheses: cached, cached: true });

    if (!limiter.take(clientIp(c.req.header('x-forwarded-for')))) {
      return c.json({ error: 'rate_limited' }, 429);
    }

    try {
      const drafts = await llm.draft(account);
      const { kept, dropped } = groundHypotheses(account, drafts);
      if (dropped.length > 0) {
        console.warn(`[grounding] dropped ${dropped.map((d) => d.reason).join(', ')} for ${account.name}`);
      }
      cache.set(key, kept);
      return c.json({ hypotheses: kept, cached: false });
    } catch (error) {
      if (error instanceof LlmRateLimitedError) return c.json({ error: 'rate_limited' }, 429);
      if (error instanceof LlmUnavailableError) return c.json({ error: 'assistant_unavailable' }, 503);
      console.error('[api] unexpected error', error);
      return c.json({ error: 'internal_error' }, 500);
    }
  });

  return app;
};

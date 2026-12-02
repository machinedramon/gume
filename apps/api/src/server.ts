import { serve } from '@hono/node-server';
import { createApp } from './app';
import { createCache, createRateLimiter } from './limits';
import { createGeminiClient } from './llm';

const apiKey = process.env.GEMINI_API_KEY?.trim();
const port = Number(process.env.PORT ?? 8787);

const app = createApp({
  llm: apiKey ? createGeminiClient(apiKey, process.env.GEMINI_MODELS?.split(',').map((m) => m.trim()).filter(Boolean)) : null,
  // Per visitor: 8 uncached drafts every 10 minutes. Whole service: 200 a day.
  limiter: createRateLimiter({ max: 8, windowMs: 10 * 60_000, dailyMax: 200 }),
  cache: createCache(500),
});

// Loopback only: the reverse proxy is the single public entry point.
serve({ fetch: app.fetch, port, hostname: '127.0.0.1' }, () => {
  console.log(`[api] listening on 127.0.0.1:${port}, assistant ${apiKey ? 'enabled' : 'not configured'}`);
});

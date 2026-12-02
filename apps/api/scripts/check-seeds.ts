/**
 * Live check: run the six seeded accounts through the real model and show
 * what the grounding filter keeps and drops. Costs six model calls.
 *
 *   npm run check:seeds -w @rw/api
 */
import { assessAttention, seedState } from '@rw/domain';
import { groundHypotheses } from '../src/grounding';
import { createGeminiClient } from '../src/llm';

const apiKey = process.env.GEMINI_API_KEY?.trim();
if (!apiKey) {
  console.error('Set GEMINI_API_KEY in apps/api/.env first.');
  process.exit(1);
}

const llm = createGeminiClient(apiKey);
const state = seedState();

for (const account of state.accounts) {
  const { daysToRenewal, status } = assessAttention(account, state.sampleDay);
  const facts = { name: account.name, acvUsd: account.acvUsd, daysToRenewal, signals: account.signals };
  const started = Date.now();
  const drafts = await llm.draft(facts);
  const { kept, dropped } = groundHypotheses(facts, drafts);
  console.log(`\n${account.name} (${status}) · ${Date.now() - started} ms · kept ${kept.length}, dropped ${dropped.length}`);
  for (const h of kept) console.log(`  + [${h.basedOn.join(', ')}] ${h.text}\n      check: ${h.check}`);
  for (const d of dropped) console.log(`  - (${d.reason}) [${d.draft.basedOn.join(', ')}] ${d.draft.text}`);
}

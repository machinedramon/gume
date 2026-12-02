import { renderFacts, SYSTEM_PROMPT } from './prompt';
import { modelOutputSchema, type AccountFacts, type HypothesisDraft } from './schema';

/** Port: anything that can turn account facts into hypothesis drafts. */
export interface LlmClient {
  draft(account: AccountFacts): Promise<HypothesisDraft[]>;
}

export class LlmUnavailableError extends Error {}
export class LlmRateLimitedError extends Error {}

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

/** The reply shape, in the schema dialect the Gemini API accepts. */
const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    hypotheses: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          text: { type: 'STRING' },
          basedOn: {
            type: 'ARRAY',
            items: { type: 'STRING', enum: ['adoption', 'support', 'sponsor', 'budget'] },
          },
          check: { type: 'STRING' },
        },
        required: ['text', 'basedOn', 'check'],
      },
    },
  },
  required: ['hypotheses'],
};

interface GeminiResponse {
  candidates?: Array<{
    finishReason?: string;
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
  }>;
}

/** One attempt against one model. `null` means "try the next model". */
const attempt = async (
  model: string,
  apiKey: string,
  account: AccountFacts,
  fetchImpl: typeof fetch,
): Promise<HypothesisDraft[] | null> => {
  let response: Response;
  try {
    response = await fetchImpl(`${ENDPOINT}/${model}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: renderFacts(account) }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
          maxOutputTokens: 8192,
        },
      }),
    });
  } catch (error) {
    console.error(`[llm] ${model} request failed: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }

  if (response.status === 429) throw new LlmRateLimitedError();
  if (response.status >= 500) {
    console.error(`[llm] ${model} answered ${response.status}`);
    return null;
  }
  if (!response.ok) {
    // A 4xx is our mistake (bad key, bad request): another model will not fix it.
    console.error(`[llm] ${model} rejected the request with ${response.status}`);
    throw new LlmUnavailableError();
  }

  const body = (await response.json()) as GeminiResponse;
  const candidate = body.candidates?.[0];
  // Blocked, cut off or empty: there is no usable output, so treat it as
  // "nothing to propose" rather than as an error the user must handle.
  if (!candidate || candidate.finishReason !== 'STOP') return [];
  const text = (candidate.content?.parts ?? [])
    .filter((part) => !part.thought)
    .map((part) => part.text ?? '')
    .join('');

  try {
    return modelOutputSchema.parse(JSON.parse(text)).hypotheses;
  } catch {
    console.error(`[llm] ${model} reply did not match the expected shape`);
    return [];
  }
};

/**
 * Adapter: Gemini through its REST API, with a schema-constrained JSON reply.
 *
 * Plain `fetch` is used instead of an SDK: it is one call, and it keeps the
 * server bundle free of a provider dependency. The reply is still validated
 * with zod, because a schema hint to a model is a request, not a guarantee.
 *
 * Models are tried in order. The default puts the lighter model first: on the
 * day this was built the larger flash models were answering 503 for minutes at
 * a time, and for a reviewer a fast, available draft beats a better one that
 * times out.
 *
 * Models are tried in order. A server error or a timeout on one moves on to
 * the next, because "model overloaded" is common and usually specific to one
 * model. Quota errors and rejected requests do not fall through.
 */
export const createGeminiClient = (
  apiKey: string,
  models: readonly string[] = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'],
  fetchImpl: typeof fetch = fetch,
): LlmClient => ({
  async draft(account) {
    for (const model of models) {
      const drafts = await attempt(model, apiKey, account, fetchImpl);
      if (drafts) return drafts;
    }
    throw new LlmUnavailableError();
  },
});

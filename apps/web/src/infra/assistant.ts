import { assessAttention, type Account, type IsoDate, type SignalKey } from '@rw/domain';

/** A hypothesis proposed by the assistant. It is a draft until the manager keeps it. */
export interface HypothesisDraft {
  text: string;
  basedOn: SignalKey[];
  check: string;
}

/**
 * Port: something that can propose hypotheses for an account.
 * The core workflow never depends on it; if it fails, the manager can still
 * write hypotheses by hand.
 */
export interface HypothesisAssistant {
  draft(account: Account, sampleDay: IsoDate, signal?: AbortSignal): Promise<HypothesisDraft[]>;
}

export class AssistantError extends Error {}

/** Adapter: the prototype's own API, which keeps the model key on the server. */
export const createHttpAssistant = (baseUrl = '/api'): HypothesisAssistant => ({
  async draft(account, sampleDay, signal) {
    const attention = assessAttention(account, sampleDay);
    let response: Response;
    try {
      response = await fetch(`${baseUrl}/hypotheses`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal,
        body: JSON.stringify({
          account: {
            name: account.name,
            acvUsd: account.acvUsd,
            daysToRenewal: attention.daysToRenewal,
            signals: account.signals,
          },
        }),
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      throw new AssistantError('The assistant could not be reached.');
    }
    if (response.status === 429) {
      throw new AssistantError('The assistant has reached its limit for now. Try again later.');
    }
    if (!response.ok) {
      throw new AssistantError('The assistant is not available right now.');
    }
    const body = (await response.json()) as { hypotheses?: HypothesisDraft[] };
    return body.hypotheses ?? [];
  },
});

import { z } from 'zod';

const SIGNAL_KEYS = ['adoption', 'support', 'sponsor', 'budget'] as const;

const observed = <T extends z.ZodTypeAny>(value: T) =>
  z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('known'), value }),
    z.object({ kind: z.literal('unknown'), reason: z.string().max(200) }),
  ]);

/**
 * What the browser may send. Free-text fields are capped: they are written by
 * the user and end up inside a model prompt, so they are treated as data and
 * kept short.
 */
export const requestSchema = z.object({
  account: z.object({
    name: z.string().min(1).max(80),
    acvUsd: z.number().int().min(0).max(1_000_000_000),
    daysToRenewal: z.number().int().min(-3650).max(3650),
    signals: z.object({
      adoption: observed(
        z.object({
          currentPct: z.number().min(0).max(100),
          previousPct: z.number().min(0).max(100).optional(),
        }),
      ),
      support: observed(
        z.object({
          state: z.enum(['none', 'open', 'resolved']),
          severity: z.enum(['critical', 'standard']).optional(),
          summary: z.string().max(300).optional(),
        }),
      ),
      sponsor: observed(
        z.object({
          stance: z.enum(['positive', 'neutral', 'negative', 'unreachable']),
          note: z.string().max(300).optional(),
        }),
      ),
      budget: observed(z.object({ state: z.enum(['no_blocker_reported', 'approval_pending', 'approved']) })),
    }),
  }),
});

export type AccountFacts = z.infer<typeof requestSchema>['account'];

/** The shape the model is constrained to return. */
export const modelOutputSchema = z.object({
  hypotheses: z.array(
    z.object({
      text: z.string(),
      basedOn: z.array(z.enum(SIGNAL_KEYS)),
      check: z.string(),
    }),
  ),
});

export type HypothesisDraft = z.infer<typeof modelOutputSchema>['hypotheses'][number];

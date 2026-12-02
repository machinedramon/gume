/**
 * A reading that may not exist.
 *
 * Every signal in the workbench is wrapped in `Observed`. There is no numeric
 * fallback for a missing reading, so "adoption unknown" cannot be silently
 * read as "adoption 0%" anywhere in the code base: the compiler forces every
 * consumer to handle the `unknown` branch.
 */
export type Observed<T> =
  | { readonly kind: 'known'; readonly value: T }
  | { readonly kind: 'unknown'; readonly reason: string };

export const known = <T>(value: T): Observed<T> => ({ kind: 'known', value });

export const unknown = <T = never>(reason: string): Observed<T> => ({
  kind: 'unknown',
  reason,
});

export const isKnown = <T>(o: Observed<T>): o is { kind: 'known'; value: T } =>
  o.kind === 'known';

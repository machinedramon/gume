import { CONCERN_RULES, SIGNAL_LABELS, type SignalKey } from '@rw/domain';

/** The plain-language description of a rule, for evidence that no longer holds. */
export const describeRule = (ruleId: string): string => {
  const rule = CONCERN_RULES.find((r) => r.id === ruleId);
  if (rule) return rule.description.replace(/\.$/, '');
  const [signal] = ruleId.split('.') as [SignalKey];
  return `${SIGNAL_LABELS[signal] ?? 'A reading'} was unknown`;
};

import { createContext, useContext, type ReactNode } from 'react';
import type { HypothesisAssistant } from '../infra/assistant';

const AssistantContext = createContext<HypothesisAssistant | null>(null);

export function AssistantProvider({
  assistant,
  children,
}: {
  assistant: HypothesisAssistant;
  children: ReactNode;
}) {
  return <AssistantContext.Provider value={assistant}>{children}</AssistantContext.Provider>;
}

export const useAssistant = (): HypothesisAssistant => {
  const value = useContext(AssistantContext);
  if (!value) throw new Error('useAssistant must be used inside AssistantProvider');
  return value;
};

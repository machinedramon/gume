import { createContext, useContext } from 'react';

/** Shell-level actions any screen may trigger. */
export interface ShellUi {
  openGuide: () => void;
}

export const ShellUiContext = createContext<ShellUi>({ openGuide: () => {} });
export const useShellUi = (): ShellUi => useContext(ShellUiContext);

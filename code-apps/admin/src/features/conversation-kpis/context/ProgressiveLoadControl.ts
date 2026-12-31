import { createContext, useContext } from "react";

export interface ProgressiveLoadControl {
  cancelAll: () => void;
  registerCancel: (cancel: () => void) => () => void;
}

export const ProgressiveLoadControlContext =
  createContext<ProgressiveLoadControl | null>(null);

/** Returns the feature-level progressive loading controls when available. */
export function useProgressiveLoadControl() {
  return useContext(ProgressiveLoadControlContext);
}

import { createContext, useContext } from "react";
import type { Benchmark } from "../models/types";

/** Router state that asks the Response Analyzer page to open a test's results. */
export const OPEN_TEST_STATE = "responseAnalyzerTestId";

export interface ResponseAnalyzerRunnerValue {
  /**
   * Follows a test (just started, or opened while it runs) and opens its progress dialog; other followed tests keep
   * their badges.
   */
  track: (test: Benchmark) => void;
  /** Height (px) of the badges at the bottom right, so a page can add room to scroll its content out from under them. */
  badgesHeight: number;
}

export const ResponseAnalyzerRunnerContext = createContext<ResponseAnalyzerRunnerValue | null>(null);

export function useResponseAnalyzerRunner(): ResponseAnalyzerRunnerValue {
  const value = useContext(ResponseAnalyzerRunnerContext);
  if (!value) throw new Error("useResponseAnalyzerRunner must be used inside <ResponseAnalyzerRunnerProvider>.");
  return value;
}

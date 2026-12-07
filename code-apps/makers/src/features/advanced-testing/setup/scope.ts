/**
 * Setup scopes: what a Setup page manages. Advanced Testing's own scope is the
 * default for every Setup section and hook, so its behaviour and cached query
 * keys are unchanged; other features (Response Analyzer) pass their own scope.
 */
import type { SetupScope } from "./contracts/types";
import { REQUIRED_CRS } from "./services/connectionReferenceService";
import { ADVANCED_TESTING_EV_SCHEMA_NAMES } from "./services/environmentVariableService";

export const ADVANCED_TESTING_SETUP_SCOPE: SetupScope = {
  id: "advanced-testing",
  solutionName: "Copilot Studio Kit",
  connectionReferences: REQUIRED_CRS,
  environmentVariables: ADVANCED_TESTING_EV_SCHEMA_NAMES,
  flows: null,
};

/** Extra query key segment for a scope: none for Advanced Testing, so its existing keys stay as they were. */
export function scopeKey(scope: SetupScope): string[] {
  return scope.id === ADVANCED_TESTING_SETUP_SCOPE.id ? [] : [scope.id];
}

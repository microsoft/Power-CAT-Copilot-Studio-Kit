/**
 * Advanced Testing — Setup screen (sub-feature root).
 *
 * Mounted lazily from `AdvancedTestingRouter` at `/advanced-testing/setup`.
 * Connections, Flows and Environment Variables for Advanced Testing, laid out by
 * the shared `SetupPage` (also used by Response Analyzer's setup).
 */

import { SetupPage } from "./SetupPage";
import type { SetupSection } from "./SetupPage";

const SECTIONS: readonly SetupSection[] = [
  { id: "connections", title: "Connections" },
  { id: "flows", title: "Flows" },
  { id: "environment-variables", title: "Environment Variables" },
];

export default function SetupScreen() {
  return (
    <SetupPage
      sections={SECTIONS}
      description="Configure the connections, cloud flows, and environment variables that Advanced Testing depends on."
      backName="Advanced Testing"
      backTo="/advanced-testing"
    />
  );
}

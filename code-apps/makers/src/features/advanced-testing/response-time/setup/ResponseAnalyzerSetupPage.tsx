/**
 * Response Analyzer › Settings (/advanced-testing/response-analyzer/setup): the Advanced Testing Setup layout
 * with Response Analyzer's environment variables (prompts per test, runs per test), connection references and
 * flows, in that order.
 */
import { useQueryClient } from "@tanstack/react-query";
import { FluentProvider } from "@fluentui/react-components";
import { responseAnalyzerTheme } from "../theme";
import { SetupPage } from "../../setup/SetupPage";
import type { SetupSection } from "../../setup/SetupPage";
import { responseTimeKeys } from "../hooks/useResponseTime";
import { FEATURE_NAME, FEATURE_PATH } from "../models/types";
import { RESPONSE_ANALYZER_SETUP_SCOPE } from "./responseAnalyzerSetupScope";

const SECTIONS: readonly SetupSection[] = [
  { id: "environment-variables", title: "Environment Variables" },
  { id: "connections", title: "Connection References" },
  { id: "flows", title: "Flows" },
];

export default function ResponseAnalyzerSetupPage() {
  const queryClient = useQueryClient();
  // Same theme as the other Response Analyzer pages, so Save, Turn on all and the links use the same brand colour.
  return (
    <FluentProvider theme={responseAnalyzerTheme} style={{ backgroundColor: "transparent" }}>
    <SetupPage
      scope={RESPONSE_ANALYZER_SETUP_SCOPE}
      sections={SECTIONS}
      description={`Configure the environment variables, connection references, and cloud flows that ${FEATURE_NAME} depends on.`}
      backName={FEATURE_NAME}
      backTo={`/advanced-testing/${FEATURE_PATH}`}
      // The page reads prompts per test and runs per test from its settings query.
      onEnvironmentVariablesSaved={() => void queryClient.invalidateQueries({ queryKey: responseTimeKeys.settings() })}
    />
    </FluentProvider>
  );
}

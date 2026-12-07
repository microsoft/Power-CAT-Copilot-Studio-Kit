/**
 * Advanced Testing feature router. Landing lives at `/advanced-testing/`;
 * Setup lives at `/advanced-testing/setup`; Response Analyzer at `/advanced-testing/response-analyzer`
 * (its Settings at `/advanced-testing/response-analyzer/setup`).
 */

import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Spinner, makeStyles, tokens } from "@fluentui/react-components";
import AdvancedTesting from "./AdvancedTesting";
import { FEATURE_PATH } from "./response-time/models/types";
import { useFeatureTelemetry } from "../../shared/hooks/useFeatureTelemetry";

const Setup = lazy(() => import("./setup/SetupScreen"));
const ModelAssessment = lazy(() => import("../model-assessment/ModelAssessmentPage"));
const ResponseTime = lazy(() => import("./response-time/ResponseTimePage"));
const ResponseAnalyzerSetup = lazy(() => import("./response-time/setup/ResponseAnalyzerSetupPage"));

const useStyles = makeStyles({
  fallback: {
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    padding: tokens.spacingVerticalXXL,
  },
});

function Fallback() {
  const styles = useStyles();
  return (
    <div className={styles.fallback} role="status" aria-live="polite">
      <Spinner label="Loading…" />
    </div>
  );
}

export default function AdvancedTestingRouter() {
  useFeatureTelemetry('advanced-testing', 'Advanced Testing');
  return (
    <Suspense fallback={<Fallback />}>
      <Routes>
        <Route index element={<AdvancedTesting />} />
        <Route path="setup" element={<Setup />} />
        <Route path="model-assessment" element={<ModelAssessment />} />
        <Route path={FEATURE_PATH} element={<ResponseTime />} />
        <Route path={`${FEATURE_PATH}/setup`} element={<ResponseAnalyzerSetup />} />
        {/* Earlier names of the page; kept so saved links still work. */}
        <Route path="response-analyser" element={<Navigate to={`../${FEATURE_PATH}`} replace />} />
        <Route path="response-analyser/setup" element={<Navigate to={`../${FEATURE_PATH}/setup`} replace />} />
        <Route path="response-time" element={<Navigate to={`../${FEATURE_PATH}`} replace />} />
        <Route path="response-consistency" element={<Navigate to={`../${FEATURE_PATH}`} replace />} />
        <Route path="*" element={<Navigate to="" replace />} />
      </Routes>
    </Suspense>
  );
}

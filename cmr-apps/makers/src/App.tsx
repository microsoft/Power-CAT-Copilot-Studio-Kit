import { Suspense, lazy, useEffect } from 'react';
import { HashRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Spinner, makeStyles, tokens } from '@fluentui/react-components';
import { Layout } from './shared/components/Layout';
import { LazyLoadErrorBoundary } from './shared/components/LazyLoadErrorBoundary';
import { navigationConfig } from './shared/config/navigation';
import { ArtifactReviewRunnerProvider } from './features/agent-review-tool/skills-automations/context/ArtifactReviewRunner';
import { CopilotReviewRunnerProvider } from './features/agent-review-tool/agents-experience/context/CopilotReviewRunner';
import { StandardReviewRunnerProvider } from './features/agent-review-tool/context/StandardReviewRunner';
import { DAReviewRunnerProvider } from './features/agent-review-tool/declarative-agent/context/DAReviewRunner';
import { ReviewWorkflowRouteNotice } from './features/agent-review-tool/components/ReviewWorkflowNotice';
import { markTelemetryReady } from './shared/services/featureTelemetry';
import './App.css';

const CopilotReviewRoute = lazy(
  () => import('./features/agent-review-tool/agents-experience/CopilotReviewRoute')
);
const DeclarativeReviewRoute = lazy(
  () => import('./features/agent-review-tool/declarative-agent/DeclarativeReviewRoute')
);
const StandardReviewRoute = lazy(
  () => import('./features/agent-review-tool/components/review-page/StandardReviewRoute')
);
const SkillsReviewRoute = lazy(
  () => import('./features/agent-review-tool/skills-automations/SkillsReviewRoute')
);

/**
 * Old links used `/agent-review-tool/modern/:botId`. Keep the query string,
 * because the review screen reads `view` and `run` from it.
 */
function LegacyModernReviewRedirect() {
  const { pathname, search } = useLocation();
  const next = pathname.replace('/agent-review-tool/modern/', '/agent-review-tool/copilot/');
  return <Navigate to={`${next}${search}`} replace />;
}

const useLoadingStyles = makeStyles({
  container: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    height: '100vh',
    width: '100%',
    flexDirection: 'column',
    gap: tokens.spacingVerticalL,
  },
});

function LoadingFallback() {
  const styles = useLoadingStyles();
  return (
    <div className={styles.container} role="status" aria-live="polite">
      <Spinner size="extra-large" label="Loading..." labelPosition="below" />
    </div>
  );
}

const DEFAULT_ROUTE = navigationConfig.sections[0]?.routes[0]?.path ?? '/';

export default function App() {
  const allRoutes = navigationConfig.sections.flatMap((section) => section.routes);

  useEffect(() => {
    markTelemetryReady();
  }, []);

  return (
    <HashRouter>
      <ArtifactReviewRunnerProvider>
        <CopilotReviewRunnerProvider>
          <DAReviewRunnerProvider>
            <StandardReviewRunnerProvider>
              <LazyLoadErrorBoundary>
                <Layout>
                  <ReviewWorkflowRouteNotice />
                  <Suspense fallback={<LoadingFallback />}>
                    <Routes>
                      {allRoutes.map((route) => (
                        <Route key={route.path} path={route.path} element={<route.component />} />
                      ))}
                      <Route path="/agent-review-tool/copilot/:botId" element={<CopilotReviewRoute />} />
                      <Route path="/agent-review-tool/declarative/:reviewId" element={<DeclarativeReviewRoute />} />
                      <Route path="/agent-review-tool/standard/:botId" element={<StandardReviewRoute />} />
                      <Route path="/agent-review-tool/skills/:reviewId" element={<SkillsReviewRoute />} />
                      <Route path="/agent-review-tool/modern/:botId" element={<LegacyModernReviewRedirect />} />
                      <Route path="*" element={<Navigate to={DEFAULT_ROUTE} replace />} />
                    </Routes>
                  </Suspense>
                </Layout>
              </LazyLoadErrorBoundary>
            </StandardReviewRunnerProvider>
          </DAReviewRunnerProvider>
        </CopilotReviewRunnerProvider>
      </ArtifactReviewRunnerProvider>
    </HashRouter>
  );
}
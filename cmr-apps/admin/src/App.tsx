import { Suspense, useEffect } from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Spinner, makeStyles, tokens } from '@fluentui/react-components';
import { Layout } from './shared/components/Layout';
import { LazyLoadErrorBoundary } from './shared/components/LazyLoadErrorBoundary';
import { navigationConfig } from './shared/config/navigation';
import { markTelemetryReady } from './shared/services/featureTelemetry';
import './App.css';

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
      <LazyLoadErrorBoundary>
        <Layout>
          <Suspense fallback={<LoadingFallback />}>
            <Routes>
              {allRoutes.map((route) => (
                <Route key={route.path} path={route.path} element={<route.component />} />
              ))}
              <Route path="*" element={<Navigate to={DEFAULT_ROUTE} replace />} />
            </Routes>
          </Suspense>
        </Layout>
      </LazyLoadErrorBoundary>
    </HashRouter>
  );
}

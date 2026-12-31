import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { PageLoader } from '../../shared/components/PageLoader';
import { useFeatureTelemetry } from '../../shared/hooks/useFeatureTelemetry';

const ComplianceDashboardScreen = lazy(() => import('./screens/ComplianceDashboardScreen'));
const CasesScreen = lazy(() => import('./screens/CasesScreen'));
const CaseDetailsScreen = lazy(() => import('./screens/CaseDetailsScreen'));
const ComplianceSettingsScreen = lazy(() => import('./screens/ComplianceSettingsScreen'));

export default function ComplianceHubPage() {
  useFeatureTelemetry('compliance-hub', 'Compliance Hub');
  return (
    <Suspense fallback={<PageLoader ariaLabel="Loading the Compliance Hub" />}>
      <Routes>
        <Route index element={<ComplianceDashboardScreen />} />
        <Route path="cases" element={<CasesScreen />} />
        <Route path="cases/:caseId" element={<CaseDetailsScreen />} />
        <Route path="settings" element={<ComplianceSettingsScreen />} />
        <Route path="*" element={<Navigate to="/compliance-hub" replace />} />
      </Routes>
    </Suspense>
  );
}

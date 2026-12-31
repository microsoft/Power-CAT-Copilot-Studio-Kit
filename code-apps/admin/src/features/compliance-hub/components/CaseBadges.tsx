import { Badge } from '@fluentui/react-components';
import type { CaseStatus, RiskLevel } from '../contracts/types';
import { riskColor, statusColor } from '../services/complianceLogic';

export function RiskBadge({ level }: { level: RiskLevel }) {
  return (
    <Badge appearance="tint" shape="rounded" color={riskColor(level)}>
      {level}
    </Badge>
  );
}

export function StatusBadge({ status }: { status: CaseStatus }) {
  return (
    <Badge appearance="tint" shape="rounded" color={statusColor(status)}>
      {status}
    </Badge>
  );
}

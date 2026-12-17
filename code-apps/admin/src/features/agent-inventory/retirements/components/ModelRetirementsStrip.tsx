import {
  Badge,
  Body1,
  Body1Strong,
  Button,
  Caption1,
  Spinner,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import {
  DocumentSearch20Regular,
  ShieldCheckmark20Regular,
  ShieldError20Regular,
} from '@fluentui/react-icons';
import { useAgentInventorySurfaceStyles } from '../../styles/surfaceStyles';
import { useModelRetirements } from '../hooks/useModelRetirements';
import { formatDateOnly } from '../services/retirementLogic';

const useStyles = makeStyles({
  root: {
    minHeight: '56px',
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    columnGap: tokens.spacingHorizontalL,
    rowGap: tokens.spacingVerticalS,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalL}`,
    boxSizing: 'border-box',
  },
  title: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
  },
  iconOk: { color: tokens.colorBrandForeground1, display: 'flex' },
  iconAlert: { color: tokens.colorPaletteRedForeground1, display: 'flex' },
  summary: {
    flex: '1 1 320px',
    minWidth: 0,
    color: tokens.colorNeutralForeground2,
  },
  actions: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    marginInlineStart: 'auto',
  },
  muted: { color: tokens.colorNeutralForeground3 },
});

interface ModelRetirementsStripProps {
  onReview: () => void;
}

/** Agent Inventory dashboard strip: how many agents are on models that are being retired. */
export function ModelRetirementsStrip({ onReview }: ModelRetirementsStripProps) {
  const styles = useStyles();
  const surface = useAgentInventorySurfaceStyles();
  const { summary, latestScan, scanRunning, isLoading, isError } = useModelRetirements();

  const pressing = summary.urgentImpacts;
  let badge: { text: string; color: 'success' | 'danger' | 'informative' };
  if (isError) badge = { text: 'Unavailable', color: 'informative' };
  else if (summary.urgentImpacts > 0) badge = { text: `${summary.urgentImpacts} urgent`, color: 'danger' };
  else badge = { text: 'No urgent impacts', color: 'success' };

  const nextMigration = summary.nextMigrationDate
    ? `Next retirement date: ${formatDateOnly(summary.nextMigrationDate)}`
    : 'No upcoming matched retirement dates';

  const scanText = scanRunning
    ? 'Scan in progress'
    : latestScan?.completedOn
      ? `Last scan: ${new Date(latestScan.completedOn).toLocaleString()}`
      : 'Not scanned yet';

  return (
    <section
      className={mergeClasses(surface.section, styles.root)}
      aria-label="Model retirements"
    >
      <div className={styles.title}>
        <span className={pressing > 0 ? styles.iconAlert : styles.iconOk} aria-hidden="true">
          {pressing > 0 ? <ShieldError20Regular /> : <ShieldCheckmark20Regular />}
        </span>
        <Body1Strong>Model retirements</Body1Strong>
        {!isLoading && (
          <Badge appearance="tint" shape="rounded" color={badge.color}>{badge.text}</Badge>
        )}
      </div>

      <Body1 className={styles.summary} aria-live="polite">
        {isLoading && <Spinner size="extra-tiny" label="Checking model retirements…" labelPosition="after" />}
        {!isLoading && isError && 'Model retirement data could not be loaded.'}
        {!isLoading && !isError && (
          <>
            <strong>{summary.impactedAgents.toLocaleString()}</strong> impacted {summary.impactedAgents === 1 ? 'agent' : 'agents'}
            {' · '}
            <strong>{summary.impactedModels.toLocaleString()}</strong> {summary.impactedModels === 1 ? 'model' : 'models'}
            {' · '}
            {nextMigration}
            {summary.needsReview > 0 && ` · ${summary.needsReview} catalog ${summary.needsReview === 1 ? 'entry needs' : 'entries need'} review`}
          </>
        )}
      </Body1>

      <div className={styles.actions}>
        <Caption1 className={styles.muted}>{scanText}</Caption1>
        <Button
          appearance="outline"
          icon={<DocumentSearch20Regular />}
          onClick={onReview}
          aria-label="Review model retirements"
        >
          Review
        </Button>
      </div>
    </section>
  );
}

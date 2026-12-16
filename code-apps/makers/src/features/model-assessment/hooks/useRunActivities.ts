import { useQuery } from '@tanstack/react-query';
import type { RunActivitiesVM } from '../contracts/activities';
import type { EvaluationRunVM } from '../contracts/model-assessment';
import {
  findAppInsightsConfiguration,
  getRunActivities,
  type ActivityAgent,
  type AppInsightsConfiguration,
} from '../services/activity-service';

export interface RunActivitiesOutcome {
  runId: string;
  activities?: RunActivitiesVM;
  error?: string;
}

export interface ActivityComparisonData {
  configuration?: AppInsightsConfiguration;
  byRun: Map<string, RunActivitiesOutcome>;
  /** When Application Insights was read (epoch ms). */
  readAt: number;
}

type ActivityRun = Pick<EvaluationRunVM, 'id' | 'createdOn' | 'startedOn' | 'completedOn'>;

/**
 * Activity counts of the selected Copilot Studio evaluation runs, read only when
 * `enabled` (the Activities tab is open). A run that can't be read keeps its own
 * error, so the other runs still show.
 */
export function useRunActivities(agent: ActivityAgent | undefined, runs: ActivityRun[], enabled: boolean) {
  const ids = runs.map((run) => run.id.toLowerCase()).sort();
  return useQuery({
    queryKey: ['mat', 'run-activities', agent?.botId ?? '', agent?.schema ?? '', agent?.kitConfigurationId ?? '', ...ids],
    enabled: enabled && Boolean(agent) && runs.length > 0,
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async (): Promise<ActivityComparisonData> => {
      const configuration = await findAppInsightsConfiguration(agent!);
      const byRun = new Map<string, RunActivitiesOutcome>();
      if (!configuration || !agent?.schema) return { configuration, byRun, readAt: Date.now() };
      const outcomes = await Promise.allSettled(runs.map((run) => getRunActivities(configuration.id, agent.schema!, run)));
      runs.forEach((run, index) => {
        const outcome = outcomes[index];
        byRun.set(run.id, outcome.status === 'fulfilled'
          ? { runId: run.id, activities: outcome.value }
          : { runId: run.id, error: outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason) });
      });
      return { configuration, byRun, readAt: Date.now() };
    },
  });
}

import type { QueryClient } from '@tanstack/react-query';
import type { ConversationAnalysisRunState } from '../hooks/useConversationAnalysis';
import { queryKeys } from '../hooks/queryKeys';
import { agentResultsPath } from './resultsOrigin';

export interface AnalysisRunErrorItem {
  conversationId: string;
  message: string;
}

export interface AnalysisRunErrorDetails {
  runError?: string;
  failures: AnalysisRunErrorItem[];
}

interface AnalysisRunNotification {
  intent: 'success' | 'warning' | 'error';
  title: string;
  body: string;
  resultsPath?: string;
  /** Present when the run had failures; snapshotted so later runs don't change it. */
  errors?: AnalysisRunErrorDetails;
}

/** Claims a finished run once, including across route changes and StrictMode effect replays. */
export function claimAnalysisRunNotification(client: QueryClient): AnalysisRunNotification | undefined {
  const key = queryKeys.conversationAnalysisRun();
  const run = client.getQueryData<ConversationAnalysisRunState | null>(key);
  if (!run || run.status === 'running' || run.notificationShown) return undefined;

  const failures = run.outcomes.filter((outcome) => outcome.status === 'failed');
  const failed = failures.length;
  const succeeded = run.outcomes.length - failed;
  const conversations = `${succeeded.toLocaleString()} ${succeeded === 1 ? 'conversation' : 'conversations'}`;
  const resultsPath = succeeded > 0 && run.agents.length === 1
    ? agentResultsPath(run.agents[0].id, {
      promptId: run.promptId,
      origin: run.origin,
      environmentUrl: run.environmentUrl,
      agentName: run.agentName,
      returnTo: run.returnTo,
    })
    : undefined;

  const hasErrors = run.status === 'failed' || failed > 0;
  // Matches when AnalysisRunLogService writes an error log.
  const logHint = hasErrors && run.logsErrors !== false
    ? ' Check the error details in the Copilot Studio Kit logs table.'
    : '';
  const errors: AnalysisRunErrorDetails | undefined = hasErrors
    ? {
      runError: run.status === 'failed' ? run.error : undefined,
      failures: failures.map((f) => ({ conversationId: f.conversationId || f.transcriptId, message: f.summary })),
    }
    : undefined;

  client.setQueryData<ConversationAnalysisRunState>(key, { ...run, notificationShown: true });

  if (run.status === 'failed') {
    return {
      intent: 'error',
      title: 'Analysis failed',
      body: `${run.error ?? 'Unable to complete analysis.'}${succeeded > 0 ? ` ${conversations} were analyzed.` : ''}${logHint}`,
      resultsPath,
      errors,
    };
  }

  if (run.status === 'cancelled') {
    return {
      intent: 'warning',
      title: 'Analysis stopped',
      body: `${succeeded.toLocaleString()} of ${run.total.toLocaleString()} conversations analyzed with “${run.promptName}”. ${run.total - succeeded} not analyzed. Select them again to resume.${logHint}`,
      resultsPath,
      errors,
    };
  }

  return {
    intent: failed > 0 ? 'warning' : 'success',
    title: 'Analysis complete',
    body: `${conversations} analyzed with “${run.promptName}”. ${failed.toLocaleString()} failed.${logHint}`,
    resultsPath,
        errors,
  };
}

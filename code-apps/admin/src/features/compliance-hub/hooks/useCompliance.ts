import { useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getContext } from '@microsoft/power-apps/app';
import { fetchEnvironmentVariables, saveEnvironmentVariable } from '../../../shared/services/featureSetupService';
import { CASE_SETTING_VARIABLES, COMPLIANCE_HUB_SETUP, type CaseSettingKey } from '../contracts/setupConfig';
import type {
  BulkDecisionResult, CaseAction, CaseDecision, ComplianceCase, EnforcementAction, RiskLevel, ThresholdRuleInput,
} from '../contracts/types';
import { CaseNotFoundError, ComplianceService } from '../services/ComplianceService';
import { caseActionApplied, errorText, runWithConcurrency, scanStillStarting } from '../services/complianceLogic';
import { readCaseSettings, type CaseSettingsSnapshot } from '../services/settingsLogic';

const SCAN_POLL_MS = 10_000;
const BULK_CONCURRENCY = 3;

export const complianceKeys = {
  root: ['compliance-hub'] as const,
  cases: () => [...complianceKeys.root, 'cases'] as const,
  case: (id: string) => [...complianceKeys.root, 'case', id] as const,
  notes: (id: string) => [...complianceKeys.root, 'notes', id] as const,
  totalAgents: () => [...complianceKeys.root, 'total-agents'] as const,
  scan: () => [...complianceKeys.root, 'scan'] as const,
  thresholds: () => [...complianceKeys.root, 'thresholds'] as const,
  policies: () => [...complianceKeys.root, 'policies'] as const,
  settings: () => [...complianceKeys.root, 'settings'] as const,
  emailTemplates: () => [...complianceKeys.root, 'email-templates'] as const,
};

/** The signed-in user's principal name, passed to the decision flows as the decision maker. */
async function currentUserPrincipal(): Promise<string> {
  const context = await getContext();
  const upn = context.user.userPrincipalName;
  if (!upn) throw new Error('The signed-in user could not be identified.');
  return upn;
}

export function useComplianceCases() {
  return useQuery({
    queryKey: complianceKeys.cases(),
    queryFn: () => ComplianceService.listCases(),
    refetchOnWindowFocus: false,
  });
}

export function useComplianceCase(caseId: string | undefined) {
  return useQuery({
    queryKey: complianceKeys.case(caseId ?? ''),
    queryFn: () => ComplianceService.getCase(caseId!),
    enabled: Boolean(caseId),
    retry: (failureCount, error) => !(error instanceof CaseNotFoundError) && failureCount < 3,
    refetchOnWindowFocus: false,
  });
}

export function useCaseNotes(caseId: string | undefined) {
  return useQuery({
    queryKey: complianceKeys.notes(caseId ?? ''),
    queryFn: () => ComplianceService.listNotes(caseId!),
    enabled: Boolean(caseId),
    refetchOnWindowFocus: false,
  });
}

export function useTotalAgents() {
  return useQuery({
    queryKey: complianceKeys.totalAgents(),
    queryFn: () => ComplianceService.getTotalAgents(),
    refetchOnWindowFocus: false,
  });
}

/** Latest compliance scan state; polls while a scan runs and refreshes the cases when it ends. */
export function useComplianceScan() {
  const queryClient = useQueryClient();
  const started = useRef<{ at: number; seenRunning: boolean } | null>(null);
  const status = useQuery({
    queryKey: complianceKeys.scan(),
    queryFn: async () => {
      const previous = queryClient.getQueryData<boolean>(complianceKeys.scan());
      let running = await ComplianceService.isScanRunning();
      const startInfo = started.current;
      if (startInfo) {
        if (running) startInfo.seenRunning = true;
        else if (scanStillStarting(startInfo.at, startInfo.seenRunning, Date.now())) running = true;
        else started.current = null;
      }
      if (previous && !running) void queryClient.invalidateQueries({ queryKey: complianceKeys.cases() });
      return running;
    },
    refetchInterval: (query) => (query.state.data ? SCAN_POLL_MS : false),
    refetchOnWindowFocus: false,
  });
  const start = useMutation({
    mutationFn: () => ComplianceService.startScan(),
    onSuccess: () => {
      started.current = { at: Date.now(), seenRunning: false };
      queryClient.setQueryData(complianceKeys.scan(), true);
      void queryClient.invalidateQueries({ queryKey: complianceKeys.scan() });
    },
  });
  return { running: status.data === true, start };
}

export function useRefreshCompliance() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: complianceKeys.root });
}

export function useCaseDecision() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { decision: CaseDecision; item: ComplianceCase; comments?: string }) => {
      const decidedBy = await currentUserPrincipal();
      return ComplianceService.decide(input.decision, {
        caseId: input.item.id,
        caseNumber: input.item.caseNumber,
        approvalId: input.item.approvalId,
        comments: input.comments,
        decidedBy,
      });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: complianceKeys.root }),
  });
}

/** Approves each case in turn; a failure on one case does not stop the others. */
export function useBulkApprove() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { items: ComplianceCase[]; comments?: string }): Promise<BulkDecisionResult[]> => {
      const decidedBy = await currentUserPrincipal();
      return runWithConcurrency(input.items, BULK_CONCURRENCY, async (item) => {
        try {
          const result = await ComplianceService.decide('approve', {
            caseId: item.id,
            caseNumber: item.caseNumber,
            approvalId: item.approvalId,
            comments: input.comments,
            decidedBy,
          });
          return { caseId: item.id, caseNumber: item.caseNumber, success: true, approvalWarning: result.approvalWarning };
        } catch (error) {
          return { caseId: item.id, caseNumber: item.caseNumber, success: false, error: errorText(error) };
        }
      });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: complianceKeys.root }),
  });
}

export type { CaseAction };

// The flows behind the case actions usually finish within seconds. Wait for them so the page doesn't show the old
// state and offer the same action again.
const ACTION_POLL_MS = 2_000;
const ACTION_WAIT_MS = 30_000;

async function waitForCaseAction(action: CaseAction, caseId: string): Promise<boolean> {
  const deadline = Date.now() + ACTION_WAIT_MS;
  for (;;) {
    try {
      const { complianceCase } = await ComplianceService.getCase(caseId);
      if (caseActionApplied(action, complianceCase)) return true;
    } catch {
      // A failed read doesn't fail the action; keep waiting until the deadline.
    }
    if (Date.now() >= deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, ACTION_POLL_MS));
  }
}

export function useCaseAction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ action, caseId }: { action: CaseAction; caseId: string }): Promise<{ applied: boolean }> => {
      switch (action) {
        case 'send-intake': await ComplianceService.sendIntakeNotice(caseId); break;
        case 'quarantine': await ComplianceService.quarantine(caseId); break;
        case 'unquarantine': await ComplianceService.unquarantine(caseId); break;
        case 'delete': await ComplianceService.deleteAgent(caseId); break;
      }
      return { applied: await waitForCaseAction(action, caseId) };
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: complianceKeys.root }),
  });
}

export function useThresholds() {
  return useQuery({
    queryKey: complianceKeys.thresholds(),
    queryFn: () => ComplianceService.listThresholds(),
    refetchOnWindowFocus: false,
  });
}

export function usePolicies() {
  return useQuery({
    queryKey: complianceKeys.policies(),
    queryFn: () => ComplianceService.listPolicies(),
    refetchOnWindowFocus: false,
  });
}

export function useUpdateThreshold() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...changes }: { id: string; riskLevel?: RiskLevel; enabled?: boolean }) =>
      ComplianceService.updateThreshold(id, changes),
    onSettled: () => queryClient.invalidateQueries({ queryKey: complianceKeys.thresholds() }),
  });
}

/** Adds a threshold rule, or updates it when an id is given. */
export function useSaveThreshold() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: ThresholdRuleInput }) =>
      id ? ComplianceService.editThreshold(id, input) : ComplianceService.createThreshold(input),
    onSettled: () => queryClient.invalidateQueries({ queryKey: complianceKeys.thresholds() }),
  });
}

export function useEmailTemplates() {
  return useQuery({
    queryKey: complianceKeys.emailTemplates(),
    queryFn: () => ComplianceService.listEmailTemplates(),
    refetchOnWindowFocus: false,
  });
}

export function useSaveTemplate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...changes }: { id: string; subject?: string; body?: string }) =>
      ComplianceService.updateTemplate(id, changes),
    onSettled: () => queryClient.invalidateQueries({ queryKey: complianceKeys.emailTemplates() }),
  });
}

export function useUpdatePolicy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...changes }: { id: string; slaDays?: number; enforcementAction?: EnforcementAction }) =>
      ComplianceService.updatePolicy(id, changes),
    onSettled: () => queryClient.invalidateQueries({ queryKey: complianceKeys.policies() }),
  });
}

export function useInitializeRules() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => ComplianceService.initializeData(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: complianceKeys.root }),
  });
}

export function useCaseSettings() {
  return useQuery({
    queryKey: complianceKeys.settings(),
    queryFn: async () => readCaseSettings(await fetchEnvironmentVariables(COMPLIANCE_HUB_SETUP, null)),
    refetchOnWindowFocus: false,
  });
}

/** Saves changed case settings one at a time; stops at the first failure. */
export function useSaveCaseSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ changes, records }: {
      changes: { key: CaseSettingKey; value: string }[];
      records: CaseSettingsSnapshot['records'];
    }) => {
      for (const change of changes) {
        const record = records[change.key];
        if (!record) throw new Error(`${CASE_SETTING_VARIABLES[change.key].displayName} isn't installed in this environment.`);
        await saveEnvironmentVariable(record, change.value);
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: complianceKeys.settings() }),
  });
}

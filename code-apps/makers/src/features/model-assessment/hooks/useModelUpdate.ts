import { useIsMutating, useMutation, useMutationState, useQuery, useQueryClient } from '@tanstack/react-query';
import { AgentModelPublishError, getPreviewModelsEnabled, updateAgentModel, type ModelOption } from '../services/model-update-service';

const CURRENT_ORG = 'current';

// Bot ids repeat across environments when a solution is imported, so keys include the organization.
const updateKey = (botId: string, organization: string) =>
  ['mat', 'update-model', organization.toLowerCase(), botId] as const;

/** Whether the agent's environment allows preview and experimental models. */
export function usePreviewModelsEnabled(organization: string = CURRENT_ORG) {
  return useQuery({
    queryKey: ['mat', 'preview-models-enabled', organization.toLowerCase()],
    queryFn: () => getPreviewModelsEnabled(organization),
    staleTime: 10 * 60_000,
  });
}

/** Saves the model, publishes for Kit evaluations, then refreshes the live model and publication state. */
export function useUpdateAgentModel(
  botId: string,
  harness: boolean,
  kitMode = false,
  organization: string = CURRENT_ORG,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: updateKey(botId, organization),
    // Keep failed publications retryable when the drawer is closed and reopened.
    gcTime: Infinity,
    mutationFn: (option: ModelOption) => updateAgentModel(botId, harness, option, kitMode, organization),
    onSettled: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: ['mat', 'live-models'] }),
      queryClient.invalidateQueries({ queryKey: ['mat', 'kit-options'] }),
    ]),
  });
}

/** Whether the model is being saved or its publication is being confirmed. */
export function useModelUpdating(botId: string, organization: string = CURRENT_ORG): boolean {
  return useIsMutating({ mutationKey: updateKey(botId, organization) }) > 0;
}

export function useModelPublishFailure(
  botId: string,
  organization: string = CURRENT_ORG,
): AgentModelPublishError | undefined {
  const errors = useMutationState({
    filters: { mutationKey: updateKey(botId, organization) },
    select: (mutation) => mutation.state.error,
  });
  const error = errors.at(-1);
  return error instanceof AgentModelPublishError ? error : undefined;
}

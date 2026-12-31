/**
 * React Query key factory for the Conversation KPIs page.
 *
 * Hierarchical scalar keys give precise cache invalidation while keeping
 * keys predictable. All keys descend from `["conversation-kpis"]`.
 */

export const queryKeys = {
  all: ["conversation-kpis"] as const,

  agentConfigurations: () => [...queryKeys.all, "configurations"] as const,

  transcriptMetrics: (
    configId: string,
    startDate: string,
    endDate: string
  ) =>
    [...queryKeys.all, "transcripts", configId, startDate, endDate] as const,

  pluginRows: (
    kind: string,
    configId: string,
    startDate: string,
    endDate: string
  ) =>
    [...queryKeys.all, "plugin", kind, configId, startDate, endDate] as const,
} as const;

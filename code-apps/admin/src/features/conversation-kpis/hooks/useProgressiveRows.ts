import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import type { DateFilter } from "../contracts/types";
import {
  countRangeDays,
  createCustomDateChunk,
  createLoadedDateFilter,
  createProgressiveDateChunks,
  type ProgressiveDateChunk,
} from "../utils/progressiveDateRange";
import { REACT_QUERY_STALE_TIME } from "../contracts/types";
import { useProgressiveLoadControl } from "../context/ProgressiveLoadControl";

export interface RowsResult<TRow> {
  rows: TRow[];
}

export interface ProgressiveLoadState {
  loadedDays: number;
  totalDays: number;
  progressPercent: number;
  loadedRange?: DateFilter;
  isInitialLoading: boolean;
  isUpdating: boolean;
  isLoadingMore: boolean;
  isComplete: boolean;
  isCancelled: boolean;
  error: Error | null;
  cancel: () => void;
  retry: () => void;
}

interface InternalState<TResult> {
  requestKey: string;
  data?: TResult;
  loadedDays: number;
  totalDays: number;
  loadedRange?: DateFilter;
  isInitialLoading: boolean;
  isUpdating: boolean;
  isLoadingMore: boolean;
  isComplete: boolean;
  isCancelled: boolean;
  error: Error | null;
}

export interface UseProgressiveRowsOptions<TRow, TResult extends RowsResult<TRow>> {
  cacheKey: QueryKey;
  targetRange: DateFilter;
  isCustomRange: boolean;
  /**
   * Fetches one chunk. In `replace` mode `chunk` spans the whole loaded
   * range and `segments` lists the bounded chunks it is composed of, so
   * the service can reuse already-downloaded chunk data instead of
   * re-requesting the overlapping range.
   */
  fetchChunk: (
    chunk: ProgressiveDateChunk,
    cumulative: boolean,
    segments: ProgressiveDateChunk[],
  ) => Promise<TResult>;
  getRowKey: (row: TRow) => string;
  mergeResults?: (
    existing: TResult,
    incoming: TResult,
    mergedRows: TRow[],
  ) => TResult;
  mergeMode?: "append" | "replace";
  singleRequest?: boolean;
  /** When false the hook stays idle and issues no requests. Defaults to true. */
  enabled?: boolean;
}

function mergeRows<TRow>(
  existing: TRow[],
  incoming: TRow[],
  getRowKey: (row: TRow) => string,
): TRow[] {
  const merged = new Map<string, TRow>();
  for (const row of existing) merged.set(getRowKey(row), row);
  for (const row of incoming) merged.set(getRowKey(row), row);
  return Array.from(merged.values());
}

function toEndOfRangeIso(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
    2,
    "0",
  )}-${String(date.getDate()).padStart(2, "0")}T23:59:59.999Z`;
}

/**
 * Fetches the newest interval first, then progressively adds older chunks.
 * Chunk responses are cached independently so expanding a range reuses data.
 */
export function useProgressiveRows<
  TRow,
  TResult extends RowsResult<TRow>,
>({
  cacheKey,
  targetRange,
  isCustomRange,
  fetchChunk,
  getRowKey,
  mergeResults,
  mergeMode = "append",
  singleRequest = false,
  enabled = true,
}: UseProgressiveRowsOptions<TRow, TResult>) {
  const queryClient = useQueryClient();
  const loadControl = useProgressiveLoadControl();
  const cancellationRequested = useRef(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const retry = useCallback(() => setRetryNonce((value) => value + 1), []);
  const cacheKeyString = JSON.stringify(cacheKey);
  const stableCacheKey = useMemo(
    () => JSON.parse(cacheKeyString) as QueryKey,
    [cacheKeyString],
  );
  const requestKey = useMemo(
    () =>
      JSON.stringify([
        stableCacheKey,
        targetRange.startDate.toISOString(),
        targetRange.endDate.toISOString(),
        isCustomRange,
        mergeMode,
        singleRequest,
      ]),
    [
      stableCacheKey,
      targetRange.startDate,
      targetRange.endDate,
      isCustomRange,
      mergeMode,
      singleRequest,
    ],
  );
  const latestRequestKey = useRef(requestKey);
  latestRequestKey.current = requestKey;

  const totalDays = countRangeDays(targetRange);
  const stateCacheKey = useMemo(
    () => [...stableCacheKey, "progressive-state", requestKey] as QueryKey,
    [requestKey, stableCacheKey],
  );
  const [state, setState] = useState<InternalState<TResult>>(
    () =>
      queryClient.getQueryData<InternalState<TResult>>(stateCacheKey) ?? {
        requestKey,
        loadedDays: 0,
        totalDays,
        isInitialLoading: true,
        isUpdating: false,
        isLoadingMore: false,
        isComplete: false,
        isCancelled: false,
        error: null,
      },
  );
  useEffect(() => {
    if (state.requestKey === requestKey) {
      queryClient.setQueryData(stateCacheKey, state);
    }
  }, [queryClient, requestKey, state, stateCacheKey]);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  const cancelCurrent = useCallback(() => {
    // Cancelling the page must not discard datasets that already finished
    // (e.g. the Summary while the other tabs load in the background).
    const latest = stateRef.current;
    if (latest.isComplete && latest.requestKey === requestKey) return;
    cancellationRequested.current = true;
    void queryClient.cancelQueries({
      queryKey: [...stableCacheKey, "progressive-chunk"],
    });
    setState((previous) => ({
      ...previous,
      requestKey,
      isInitialLoading: false,
      isUpdating: false,
      isLoadingMore: false,
      isComplete: false,
      isCancelled: true,
      error: null,
    }));
  }, [queryClient, requestKey, stableCacheKey]);
  const cancel = useCallback(() => {
    if (loadControl) {
      loadControl.cancelAll();
    } else {
      cancelCurrent();
    }
  }, [cancelCurrent, loadControl]);

  useEffect(
    () => loadControl?.registerCancel(cancelCurrent),
    [cancelCurrent, loadControl],
  );

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const currentRequestKey = requestKey;
    cancellationRequested.current = false;

    const cachedState =
      queryClient.getQueryData<InternalState<TResult>>(stateCacheKey);
    if (cachedState?.isComplete) {
      setState(cachedState);
      return () => {
        cancelled = true;
      };
    }

    setState((previous) => {
      const sameRequest = previous.requestKey === currentRequestKey;
      return {
        ...previous,
        requestKey: currentRequestKey,
        data: sameRequest ? previous.data : undefined,
        loadedDays: sameRequest && previous.data ? previous.loadedDays : 0,
        totalDays,
        loadedRange: sameRequest ? previous.loadedRange : undefined,
        isInitialLoading: !sameRequest || !previous.data,
        isUpdating: sameRequest && !!previous.data,
        isLoadingMore: false,
        isComplete: false,
        isCancelled: false,
        error: null,
      };
    });

    const run = async () => {
      let accumulated: TResult | undefined;
      const cumulative = mergeMode === "replace";
      const chunks = singleRequest
        ? [createCustomDateChunk(targetRange, 0, totalDays)]
        : createProgressiveDateChunks(targetRange);
      const segments: ProgressiveDateChunk[] = [];

      try {
        for (const chunk of chunks) {
          segments.push(chunk);
          // Cumulative datasets are recomputed over the whole loaded range,
          // so only re-aggregate at milestones; the intermediate bounded
          // chunks are downloaded as segments of the next milestone.
          if (cumulative && !chunk.isMilestone) continue;

          const requestChunk: ProgressiveDateChunk = cumulative
            ? {
                ...chunk,
                endDate: new Date(targetRange.endDate),
                endIso: toEndOfRangeIso(targetRange.endDate),
                days: chunk.loadedDays,
              }
            : chunk;
          const requestSegments = cumulative ? [...segments] : [chunk];
          const result = await queryClient.fetchQuery<TResult>({
            queryKey: [
              ...stableCacheKey,
              "progressive-chunk",
              requestChunk.startIso,
              requestChunk.endIso,
            ],
            queryFn: () =>
              fetchChunk(requestChunk, cumulative, requestSegments),
            staleTime: REACT_QUERY_STALE_TIME,
            retry: 2,
            retryDelay: (attempt) => Math.min(10_000, 1_000 * 2 ** attempt),
          });

          if (
            cancelled ||
            cancellationRequested.current ||
            latestRequestKey.current !== currentRequestKey
          ) {
            return;
          }

          if (!accumulated || cumulative) {
            accumulated = result;
          } else {
            const rows = mergeRows(accumulated.rows, result.rows, getRowKey);
            accumulated = mergeResults
              ? mergeResults(accumulated, result, rows)
              : { ...accumulated, ...result, rows };
          }

          const loadedDays = chunk.loadedDays;
          const complete = loadedDays >= totalDays;
          setState({
            requestKey: currentRequestKey,
            data: accumulated,
            loadedDays,
            totalDays,
            loadedRange: createLoadedDateFilter(targetRange, chunk),
            isInitialLoading: false,
            isUpdating: false,
            isLoadingMore: !complete,
            isComplete: complete,
            isCancelled: false,
            error: null,
          });
        }
      } catch (error) {
        if (
          cancelled ||
          cancellationRequested.current ||
          latestRequestKey.current !== currentRequestKey
        ) {
          return;
        }
        setState((previous) => ({
          ...previous,
          isInitialLoading: !previous.data,
          isUpdating: false,
          isLoadingMore: false,
          isComplete: false,
          isCancelled: false,
          error:
            error instanceof Error
              ? error
              : new Error("Progressive data loading failed."),
        }));
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [
    enabled,
    fetchChunk,
    getRowKey,
    mergeMode,
    mergeResults,
    queryClient,
    requestKey,
    retryNonce,
    singleRequest,
    targetRange,
    totalDays,
    stableCacheKey,
    stateCacheKey,
  ]);

  // A state left over from a previous filter selection must never be
  // reported as complete for the current one.
  const isStale = state.requestKey !== requestKey;
  const current: InternalState<TResult> = isStale
    ? {
        ...state,
        loadedDays: 0,
        totalDays,
        loadedRange: undefined,
        isInitialLoading: !state.data,
        isUpdating: !!state.data,
        isLoadingMore: false,
        isComplete: false,
        isCancelled: false,
        error: null,
      }
    : state;

  const progress: ProgressiveLoadState = {
    loadedDays: current.loadedDays,
    totalDays: current.totalDays,
    progressPercent:
      current.totalDays > 0
        ? Math.min(
            100,
            Math.round((current.loadedDays / current.totalDays) * 100),
          )
        : 0,
    loadedRange: current.loadedRange,
    isInitialLoading: current.isInitialLoading,
    isUpdating: current.isUpdating,
    isLoadingMore: current.isLoadingMore,
    isComplete: current.isComplete,
    isCancelled: current.isCancelled,
    error: current.error,
    cancel,
    retry,
  };

  return {
    data: current.data,
    isLoading: current.isInitialLoading,
    isPending: current.isInitialLoading,
    isFetching:
      current.isInitialLoading || current.isUpdating || current.isLoadingMore,
    isError: !!current.error && !current.data,
    error: current.error,
    progress,
  };
}

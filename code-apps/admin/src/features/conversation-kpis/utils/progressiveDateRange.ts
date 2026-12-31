import type { DateFilter } from "../contracts/types";

const DAY_MS = 24 * 60 * 60 * 1000;
const MILESTONES = [7, 30, 90, 180, 365] as const;
/**
 * Upper bound for a single Dataverse request window. Large tenants hold
 * lakhs of rows per year, so one request spanning several months cannot
 * finish within the page timeout. Bounded windows also keep each request
 * cacheable and shareable between tabs.
 */
export const MAX_CHUNK_DAYS = 30;

export interface ProgressiveDateChunk extends DateFilter {
  startIso: string;
  endIso: string;
  days: number;
  loadedDays: number;
  /** True when the chunk completes a 7/30/90/180/365-day milestone or the range. */
  isMilestone: boolean;
}

function localDayNumber(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;
}

function localDateFromDayNumber(dayNumber: number, endOfDay: boolean): Date {
  const utc = new Date(dayNumber * DAY_MS);
  return new Date(
    utc.getUTCFullYear(),
    utc.getUTCMonth(),
    utc.getUTCDate(),
    endOfDay ? 23 : 0,
    endOfDay ? 59 : 0,
    endOfDay ? 59 : 0,
    endOfDay ? 999 : 0,
  );
}

function toScopeIso(date: Date, endOfDay: boolean): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`;
}

/** Returns the inclusive number of calendar days in a date filter. */
export function countRangeDays(range: DateFilter): number {
  return Math.max(
    1,
    localDayNumber(range.endDate) - localDayNumber(range.startDate) + 1,
  );
}

function createChunk(
  target: DateFilter,
  loadedDays: number,
  chunkDays: number,
  isMilestone = true,
): ProgressiveDateChunk {
  const totalDays = countRangeDays(target);
  const boundedDays = Math.min(chunkDays, totalDays - loadedDays);
  const targetEndDay = localDayNumber(target.endDate);
  const chunkEndDay = targetEndDay - loadedDays;
  const chunkStartDay = chunkEndDay - boundedDays + 1;
  const startDate = localDateFromDayNumber(chunkStartDay, false);
  const endDate = localDateFromDayNumber(chunkEndDay, true);

  return {
    startDate,
    endDate,
    startIso: toScopeIso(startDate, false),
    endIso: toScopeIso(endDate, true),
    days: boundedDays,
    loadedDays: loadedDays + boundedDays,
    isMilestone,
  };
}

/**
 * Builds deterministic latest-to-oldest, non-overlapping chunks of at most
 * `MAX_CHUNK_DAYS` days, aligned to the 7/30/90/180/365-day milestones.
 * Every consumer of the same range gets identical chunk boundaries, so
 * chunk requests are shared through the query and service caches.
 */
export function createProgressiveDateChunks(
  target: DateFilter,
): ProgressiveDateChunk[] {
  const totalDays = countRangeDays(target);
  const milestones: number[] = [
    ...MILESTONES.filter((days) => days < totalDays),
    totalDays,
  ];
  const chunks: ProgressiveDateChunk[] = [];
  let loadedDays = 0;

  while (loadedDays < totalDays) {
    const nextMilestone =
      milestones.find((days) => days > loadedDays) ?? totalDays;
    const end = Math.min(nextMilestone, loadedDays + MAX_CHUNK_DAYS);
    const chunk = createChunk(
      target,
      loadedDays,
      end - loadedDays,
      end === nextMilestone,
    );
    chunks.push(chunk);
    loadedDays = chunk.loadedDays;
  }

  return chunks;
}

/** Creates a single chunk covering `chunkDays` days after `loadedDays`. */
export function createCustomDateChunk(
  target: DateFilter,
  loadedDays: number,
  chunkDays: number,
): ProgressiveDateChunk {
  return createChunk(target, loadedDays, chunkDays);
}

/** Returns the newest-through-currently-loaded range represented by a chunk. */
export function createLoadedDateFilter(
  target: DateFilter,
  chunk: ProgressiveDateChunk,
): DateFilter {
  return {
    startDate: chunk.startDate,
    endDate: new Date(target.endDate),
  };
}

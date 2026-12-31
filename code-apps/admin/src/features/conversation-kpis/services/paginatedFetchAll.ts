/**
 * paginatedFetchAll - Generic helper that follows skipToken until the
 * Dataverse OData endpoint runs out of pages.
 *
 * Duplicates the agent-insights-hub helper so the two features stay
 * decoupled.
 *
 * When `maxRows` is provided, fetching stops as soon as the accumulated
 * row count reaches the cap. This prevents the loop from pulling tens of
 * thousands of rows on populated source environments, which would freeze
 * the browser before the data could ever render.
 *
 * Defensive guards: the Power Apps SDK has been observed to occasionally
 * return a non-null skipToken on the final page (or even a token that
 * resolves to a page we've already fetched). To protect against silent
 * row-count inflation we (a) bail out if a skipToken repeats and (b)
 * cap the total iteration count. Both safeguards are no-ops on
 * well-behaved servers.
 */

import type { IOperationResult } from "@microsoft/power-apps/data";

interface IGetAllOptions {
  select?: string[];
  filter?: string;
  orderBy?: string[];
  top?: number;
  skipToken?: string;
  // Maps to the Dataverse `Prefer: odata.maxpagesize=N` request header.
  // Increasing this from the SDK default (~500) to the Dataverse hard
  // cap (5000) cuts paginated round-trip count by up to 10x for large
  // scope scans — same total payload, dramatically fewer HTTP requests.
  maxPageSize?: number;
}

type GetAllFn<T> = (options?: IGetAllOptions) => Promise<IOperationResult<T[]>>;

/** Hard cap on the pagination loop. At maxPageSize=5000 this allows up
 *  to 10M rows, well above any realistic Dataverse table scan. */
const MAX_PAGES = 2000;

export async function paginatedFetchAll<T>(
  getAll: GetAllFn<T>,
  options: IGetAllOptions & { maxRows?: number }
): Promise<T[]> {
  const { maxRows, ...passThrough } = options;
  const acc: T[] = [];
  let next: IGetAllOptions = { ...passThrough };
  const seenTokens = new Set<string>();

   
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await getAll(next);
    if (!result.success) {
      throw new Error((result.error as Error)?.message ?? "Failed to fetch records");
    }
    const rows = result.data ?? [];
    acc.push(...rows);
    if (maxRows != null && acc.length >= maxRows) {
      // Trim any overshoot from the last page and stop.
      acc.length = Math.min(acc.length, maxRows);
      break;
    }
    if (!result.skipToken || rows.length === 0) break;
    // Bail out on duplicate skipTokens to avoid re-fetching the same page
    // in a loop (which inflates the accumulator with duplicates).
    if (seenTokens.has(result.skipToken)) {
      if (typeof console !== "undefined") {
         
        console.warn(
          "[paginatedFetchAll] duplicate skipToken detected — aborting pagination",
          { page, rows: acc.length }
        );
      }
      break;
    }
    seenTokens.add(result.skipToken);
    next = { ...next, skipToken: result.skipToken };
  }

  return acc;
}

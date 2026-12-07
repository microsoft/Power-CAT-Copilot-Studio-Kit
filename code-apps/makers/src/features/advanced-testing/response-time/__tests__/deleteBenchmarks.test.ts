import { beforeEach, describe, expect, it, vi } from "vitest";

const gateway = vi.hoisted(() => ({
  listRecords: vi.fn(),
  deleteRecord: vi.fn(),
}));
// The Power Apps SDK only runs inside Power Apps: the generated connector services just need a client object to load.
vi.mock("@microsoft/power-apps/app", () => ({ getContext: vi.fn() }));
vi.mock("@microsoft/power-apps/data", () => ({ getClient: () => ({}) }));
vi.mock("../services/dataverse/dataverseGateway", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../services/dataverse/dataverseGateway")>()),
  listRecords: gateway.listRecords,
  deleteRecord: gateway.deleteRecord,
}));

const { DataverseResponseTimeService } = await import("../services/dataverse/DataverseResponseTimeService");

const RUN = "11111111-2222-4333-8444-555555555555";
const resultId = (n: number) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("Deleting runs (elastic tables: results aren't deleted with their run)", () => {
  beforeEach(() => vi.resetAllMocks());

  it("deletes the run first, then each of its results, and doesn't fail when a result can't be deleted", async () => {
    gateway.deleteRecord.mockImplementation(async (_org: string, _set: string, id: string) => {
      if (id === resultId(2)) throw new Error("throttled");
    });
    gateway.listRecords.mockResolvedValue([1, 2, 3].map((n) => ({ cat_responseanalyzerresultid: resultId(n) })));

    await expect(new DataverseResponseTimeService().deleteBenchmarks([RUN])).resolves.toBe(1);

    expect(gateway.deleteRecord.mock.calls.map(([, set, id]) => `${set}:${id}`)).toEqual([
      `cat_responseanalyzerruns:${RUN}`,
      ...[1, 2, 3].map((n) => `cat_responseanalyzerresults:${resultId(n)}`),
    ]);
    expect(gateway.listRecords).toHaveBeenCalledWith("current", "cat_responseanalyzerresults", expect.objectContaining({
      filter: `_cat_responseanalyzerrunid_value eq ${RUN}`,
    }));
  });

  it("keeps the results when the run itself couldn't be deleted", async () => {
    gateway.deleteRecord.mockRejectedValue(new Error("denied"));
    gateway.listRecords.mockResolvedValue([{ cat_responseanalyzerrunid: RUN }]);

    await expect(new DataverseResponseTimeService().deleteBenchmarks([RUN])).rejects.toThrow("denied");
    expect(gateway.deleteRecord).toHaveBeenCalledTimes(1);
  });
});

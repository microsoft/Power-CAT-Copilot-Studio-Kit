import { beforeEach, describe, expect, it, vi } from "vitest";

const service = vi.hoisted(() => ({
  ListRecordsWithOrganization: vi.fn(),
  CreateRecordWithOrganization: vi.fn(),
  UpdateRecordWithOrganization: vi.fn(),
  UpdateOnlyRecordWithOrganization: vi.fn(),
  DeleteRecordWithOrganization: vi.fn(),
  PerformUnboundActionWithOrganization: vi.fn(),
}));
vi.mock("../../../../generated/services/MicrosoftDataverseService", () => ({ MicrosoftDataverseService: service }));

const { DataverseError, createRecord, deleteRecord, describeServiceFailure, inContext, listRecords, performUnboundAction, updateRecord } =
  await import("../services/dataverse/dataverseGateway");

const failed = (message: string) => ({ success: false, error: { message } });
const PRIVILEGE = "Principal user (Id=1234) is missing prvReadcat_ResponseAnalyzerRun privilege (Id=5678) on OTC=10234 for entity 'cat_responseanalyzerrun'.";

describe("Dataverse errors in plain language", () => {
  beforeEach(() => vi.resetAllMocks());

  it("says what couldn't be done, why and what to do, with the service's text as technical details", async () => {
    service.ListRecordsWithOrganization.mockResolvedValue(failed(PRIVILEGE));
    const error = await listRecords("current", "cat_responseanalyzerruns").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DataverseError);
    expect(error).toMatchObject({
      message: "The Response Analyzer runs couldn't be loaded. You may not have permission for this in this environment. Ask your administrator to give you access, then try again.",
      details: PRIVILEGE,
      retryable: false,
    });
    expect((error as Error).message).not.toMatch(/cat_|prv|Principal/);
  });

  it("names one record for a change, and reports a call that throws (no network) like a failed one", async () => {
    service.DeleteRecordWithOrganization.mockResolvedValue(failed("Entity 'cat_responseanalyzerrun' With Id = 1 Does Not Exist"));
    await expect(deleteRecord("current", "cat_responseanalyzerruns", "1")).rejects.toMatchObject({
      message: "The run couldn't be deleted. It may already have been deleted. Refresh the page.", retryable: false,
    });
    service.CreateRecordWithOrganization.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(createRecord("current", "cat_copilotconfigurations", {})).rejects.toMatchObject({
      message: "The agent configuration couldn't be saved. The service couldn't be reached. Check your connection, then try again.",
      details: "Failed to fetch", retryable: true,
    });
  });

  it("keeps the custom API's own text as technical details, so Application Insights failures can be explained", async () => {
    const raw = "An error occurred in cat_ExecuteAppInsightsQueryWithConfig: Token generation failed: AADSTS90002: Tenant 'x' not found.";
    service.PerformUnboundActionWithOrganization.mockResolvedValue(failed(raw));
    await expect(performUnboundAction("current", "cat_ExecuteAppInsightsQueryWithConfig", {})).rejects.toMatchObject({
      message: expect.stringMatching(/^Application Insights couldn't be queried\. /), details: raw,
    });
  });

  it("updates a row in place (If-Match *), never with the upsert that replaces a whole elastic table row", async () => {
    service.UpdateOnlyRecordWithOrganization.mockResolvedValue({ success: true });
    await updateRecord("current", "cat_responseanalyzerruns", "1", { cat_runstatus: 3 });
    expect(service.UpdateOnlyRecordWithOrganization).toHaveBeenCalledWith("return=minimal", "application/json", "*", "current",
      "cat_responseanalyzerruns", "1", { cat_runstatus: 3 });
    expect(service.UpdateRecordWithOrganization).not.toHaveBeenCalled();
  });

  it("classifies common service errors, falling back to a general next step", () => {
    expect(describeServiceFailure("Resource not found for the segment 'cat_copilottestsets'.")).toMatchObject({ retryable: false, reason: expect.stringMatching(/Copilot Studio Kit may not be installed/) });
    expect(describeServiceFailure("429 Too Many Requests")).toMatchObject({ retryable: true, reason: expect.stringMatching(/busy/) });
    expect(describeServiceFailure("Something unexpected")).toEqual({
      retryable: true, reason: "Try again. If it keeps failing, share the technical details with your administrator.",
    });
  });

  it("rewords an error for its context, keeping its reason and details", () => {
    const original = new DataverseError("The agents couldn't be loaded. You may not have access…", { details: PRIVILEGE, retryable: false, reason: "You may not have access…" });
    expect(inContext(original, "The agents in Dev couldn't be loaded.")).toMatchObject({
      message: "The agents in Dev couldn't be loaded. You may not have access…", details: PRIVILEGE, retryable: false,
    });
  });
});

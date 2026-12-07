import { beforeEach, describe, expect, it, vi } from "vitest";

const update = vi.fn();
vi.mock("../../../../generated/services/MicrosoftDataverseService", () => ({
  MicrosoftDataverseService: { UpdateRecordWithOrganization: (...args: unknown[]) => update(...args) },
}));
vi.mock("../../../../generated/services/PowerAppsforMakersService", () => ({ PowerAppsforMakersService: {} }));

const { mapConnectionToReference } = await import("../services/connectionReferenceService");

describe("mapConnectionToReference", () => {
  beforeEach(() => {
    update.mockReset();
    update.mockResolvedValue({ success: true });
  });

  it("stores an older connection under its full prefixed name, not only its hex part", async () => {
    await mapConnectionToReference("cr1", "shared-microsoftcopi-00000000-0000-4000-8000-0000000000f1");
    expect(update.mock.calls[0][5]).toEqual({ connectionid: "shared-microsoftcopi-00000000-0000-4000-8000-0000000000f1" });
  });

  it("stores the last segment of a full ARM path", async () => {
    await mapConnectionToReference("cr1", "/providers/Microsoft.PowerApps/apis/shared_microsoftcopilotstudio/connections/0123456789abcdef0123456789abcdef");
    expect(update.mock.calls[0][5]).toEqual({ connectionid: "0123456789abcdef0123456789abcdef" });
  });
});

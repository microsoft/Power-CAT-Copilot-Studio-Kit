import { describe, expect, it, vi } from "vitest";

vi.mock("../../../../generated/services/MicrosoftDataverseService", () => ({ MicrosoftDataverseService: {} }));

const { deriveEnvVarsBadge } = await import("../utils/setupStatus");
type Variable = NonNullable<Parameters<typeof deriveEnvVarsBadge>[0]>[number];

const variable = (schemaName: string): Variable => ({
  definition: { id: schemaName, schemaName, displayName: schemaName, description: null, kind: "decimal", defaultValue: "1" },
  currentValue: null,
});

describe("deriveEnvVarsBadge", () => {
  it("compares with the page's own number of variables", () => {
    const two = [variable("cat_ResponseAnalyzerMaxPrompts"), variable("cat_ResponseAnalyzerRunCount")];
    expect(deriveEnvVarsBadge(two, false, false, 2)).toEqual({ kind: "none" });
    expect(deriveEnvVarsBadge(two.slice(0, 1), false, false, 2)).toEqual({ kind: "warn", label: "Definitions missing" });
  });

  it("expects the three Advanced Testing variables by default", () => {
    const two = [variable("cat_DelayforAzureApplicationInsightsEnrichment"), variable("cat_DelayforConversationTranscriptsEnrichment")];
    expect(deriveEnvVarsBadge(two, false, false)).toEqual({ kind: "warn", label: "Definitions missing" });
  });
});

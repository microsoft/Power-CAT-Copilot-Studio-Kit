import { describe, expect, it } from "vitest";
import { describeAppInsightsFailure, readableServiceText } from "../utils/appInsightsErrors";

// Shape of the custom API failure for an agent configuration whose tenant id isn't valid ("sad").
const TOKEN_FAILURE = "cat_ExecuteAppInsightsQueryWithConfig: An error occurred in cat_ExecuteAppInsightsQueryWithConfig: "
  + "System.AggregateException: One or more errors occurred. ---> Microsoft.Xrm.Sdk.InvalidPluginExecutionException: Token generation failed: "
  + "Error: BadRequest - Bad Request\\nResponse:\\n{\\u0022error\\u0022:\\u0022invalid_request\\u0022,\\u0022error_description\\u0022:"
  + "\\u0022AADSTS900023: Specified tenant identifier \\u0027sad\\u0027 is neither a valid DNS name, nor a valid external domain. "
  + "Trace ID: 00000000-0000-0000-0000-000000000000\\r\\nTimestamp: 2026-11-24 08:25:17Z\\u0022,\\u0022error_codes\\u0022:[900023]}"
  + "\\r\\n   at POWERCAT.Plugins.ApplicationInsightsApi.InvokeApplicationInsightsApi";

describe("Application Insights failures", () => {
  it("turns a token failure into a short message naming the fix, with Microsoft's reason (without its AADSTS code), and no retry", () => {
    const { title, summary, reason, message, details, retryable } = describeAppInsightsFailure(TOKEN_FAILURE);
    expect(title).toBe("Sign-in failed");
    expect(summary).toBe("No access token was issued with the Application Insights tenant ID, client ID and secret. Check that they're the app registration's values "
      + "(the tenant ID is the Microsoft Entra tenant, not the environment ID), then open this run again.");
    // The service's one-sentence reason is kept apart (shown on its own line), and after "Error:" in one-line messages.
    expect(reason).toBe("Specified tenant identifier 'sad' is neither a valid DNS name, nor a valid external domain.");
    expect(message).toBe(`${summary} Error: ${reason}`);
    // The code stays in the technical details.
    expect(details).toContain("AADSTS900023");
    // Trying again can't help until the configuration is fixed.
    expect(retryable).toBe(false);
    // The raw text stays available as technical details, with its JSON escapes decoded.
    expect(details).toContain(`{"error":"invalid_request"`);
    expect(details).not.toContain("\\u0022");
    expect(details).toContain("\n   at POWERCAT.Plugins");
  });

  it("names missing access, an unknown application and other failures", () => {
    expect(describeAppInsightsFailure("Error: Forbidden (403)")).toMatchObject({ title: "No access to Application Insights", summary: expect.stringMatching(/^The app registration can't read/), retryable: false });
    expect(describeAppInsightsFailure("{\"error\":{\"code\":\"PathNotFoundError\",\"message\":\"The requested path does not exist\"}}")).toMatchObject({
      title: "Application ID not found",
      message: "No Application Insights resource has this Application ID. Copy it from the resource's API Access page in the Azure portal, then open this run again. "
        + "Error: The requested path does not exist",
    });
    // A failure that may pass keeps Retry.
    expect(describeAppInsightsFailure("Network request failed")).toMatchObject({ title: "Application Insights couldn't be reached", reason: undefined, retryable: true });
  });

  it("decodes JSON escapes in service text", () => {
    expect(readableServiceText("\\u0022a\\u0022\\r\\nb \\\"c\\\"")).toBe("\"a\"\nb \"c\"");
  });
});

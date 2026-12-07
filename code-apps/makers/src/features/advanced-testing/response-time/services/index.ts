import type { IResponseTimeService } from "./IResponseTimeService";
import { DataverseResponseTimeService } from "./dataverse/DataverseResponseTimeService";
import { MockResponseTimeService } from "./mock/MockResponseTimeService";

/**
 * Sample data is used only in development builds running outside Power Apps (plain `vite` on
 * localhost), where connectors aren't available. Inside Power Apps (deployed or `npm run dev` local
 * play, both framed by the player) and in production builds the Dataverse service is used.
 * VITE_RESPONSE_TIME_DATA=sample|dataverse overrides the detection.
 */
function detectSampleData(): boolean {
  const override = import.meta.env.VITE_RESPONSE_TIME_DATA as string | undefined;
  if (override === "sample") return true;
  if (override === "dataverse") return false;
  return import.meta.env.DEV && typeof window !== "undefined" && window.self === window.top;
}

export const USES_SAMPLE_DATA = detectSampleData();

export const responseTimeService: IResponseTimeService = USES_SAMPLE_DATA
  ? new MockResponseTimeService()
  : new DataverseResponseTimeService();

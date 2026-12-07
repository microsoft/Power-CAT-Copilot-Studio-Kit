/**
 * The Admin app (Copilot Agent Kit for Admins) installed in the environment this app runs in, for Agent Debugger links.
 * Read from `canvasapps` of the current environment; the model-driven context is the one this app was opened with.
 * Null when the Admin app isn't installed here (the link is then hidden).
 */
import { getContext } from "@microsoft/power-apps/app";
import { getMdaContext } from "../../../../../shared/utils/mda-navigation";
import type { AgentDebuggerApp } from "../../utils/agentDebuggerLink";
import { parseAdminAppUri } from "../../utils/agentDebuggerLink";
import { CURRENT_ORG, listRecords } from "./dataverseGateway";

/** Unique name prefix of the Admin canvas app (the solution adds a suffix, e.g. cat_copilotstudiokitforadmins_85922). */
const ADMIN_APP_NAME = "cat_copilotstudiokitforadmins";

export async function loadAgentDebuggerApp(): Promise<AgentDebuggerApp | null> {
  const rows = await listRecords<{ name?: string; appopenuri?: string }>(CURRENT_ORG, "canvasapps", {
    select: ["name", "appopenuri"], filter: `startswith(name,'${ADMIN_APP_NAME}')`, top: 5, maxRecords: 5,
  });
  const app = rows.map((r) => parseAdminAppUri(r.appopenuri)).find((a) => a !== null);
  if (!app) return null;
  const tenantId = app.tenantId ?? (await getContext().then((c) => c.user.tenantId).catch(() => undefined));
  const mda = getMdaContext();
  return { ...app, tenantId, mdaOrgUrl: mda?.orgUrl, mdaAppId: mda?.appId };
}

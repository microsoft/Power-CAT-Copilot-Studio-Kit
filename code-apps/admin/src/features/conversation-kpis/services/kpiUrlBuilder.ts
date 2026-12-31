/**
 * KPI URL builder — mirrors the PBI semantic-model expression:
 *   "https://" & EnvironmentURL & "/main.aspx?pagetype=entityrecord&etn=cat_copilotkpi&id=" & Text.From([Conversation KPI ID])
 *
 * The Code App runs inside the Power Apps player (origin
 * `apps.powerapps.com`) so `window.location.host` cannot be used. The
 * outer MDA writes its Dataverse org URL to sessionStorage at boot via
 * `initMdaContextFromSdk` (see `shared/utils/mda-navigation.ts`). We read
 * the same key here so every grid surfaces a Dataverse-record deep link
 * that opens the `cat_copilotkpi` record in a new tab — identical to the
 * KPI URL column the published PBI report renders.
 *
 * When the org URL is not available (e.g. the Code App was opened
 * outside the MDA shell during local development) we return an
 * `undefined` so the row renders the em-dash placeholder instead of a
 * broken `#/kpi-details/...` route the previous implementation used.
 */
const MDA_ORG_URL_KEY = "mda_org_url";

let _cachedOrgUrl: string | null | undefined;

function readOrgUrl(): string | undefined {
  if (_cachedOrgUrl !== undefined) return _cachedOrgUrl ?? undefined;
  try {
    const v = sessionStorage.getItem(MDA_ORG_URL_KEY);
    _cachedOrgUrl = v && v.trim() ? v.trim() : null;
  } catch {
    _cachedOrgUrl = null;
  }
  return _cachedOrgUrl ?? undefined;
}

/**
 * Force-set the cached org URL. Used by tests and by the Power Apps SDK
 * bootstrap to short-circuit the sessionStorage read.
 */
export function setKpiUrlOrgUrl(url: string | undefined): void {
  _cachedOrgUrl = url ?? null;
}

/**
 * Returns the canonical PBI-style KPI URL for the given
 * `cat_copilotkpiid`, or `undefined` when the org URL is unknown.
 */
export function buildKpiUrl(kpiId: string | undefined | null): string | undefined {
  if (!kpiId) return undefined;
  const orgUrl = readOrgUrl();
  if (!orgUrl) return undefined;
  const base = orgUrl.replace(/\/$/, "");
  return `${base}/main.aspx?pagetype=entityrecord&etn=cat_copilotkpi&id=${encodeURIComponent(
    kpiId,
  )}`;
}

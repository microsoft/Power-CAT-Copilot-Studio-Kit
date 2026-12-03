/** Pulls $skiptoken out of a connector nextLink without following the link. */
export function skipTokenFrom(nextLink: string | undefined): string | undefined {
  if (!nextLink) return undefined;
  try {
    const url = new URL(nextLink, "https://placeholder.local");
    // The connector wraps the Dataverse query in an encoded `next` parameter.
    const next = url.searchParams.get("next");
    if (next) {
      const q = next.indexOf("?");
      const token = new URLSearchParams(q >= 0 ? next.slice(q + 1) : next).get("$skiptoken");
      if (token) return token;
    }
    const token = url.searchParams.get("$skiptoken");
    if (token) return token;
  } catch {
    // Fall through to the regex for non-URL values.
  }
  const m = nextLink.match(/[?&]\$skiptoken=([^&]+)/i);
  if (!m) return undefined;
  try { return decodeURIComponent(m[1]); } catch { return m[1]; }
}

export const PAGE_SIZES = [10, 25, 50];

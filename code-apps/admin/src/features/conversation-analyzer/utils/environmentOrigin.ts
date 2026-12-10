/**
 * Returns the HTTPS origin of a host-supplied environment URL (for example,
 * `https://org.crm.dynamics.com/` becomes `https://org.crm.dynamics.com`),
 * because analysis requires the URL to equal its origin. Returns undefined
 * for a URL that is not a valid HTTPS URL.
 */
export function toEnvironmentOrigin(url: string | undefined): string | undefined {
  if (!url?.trim()) return undefined;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' ? parsed.origin : undefined;
  } catch {
    return undefined;
  }
}

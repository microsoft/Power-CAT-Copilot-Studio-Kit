/** Pulls the `$skiptoken` value out of an OData `@odata.nextLink`. */
export function extractSkiptoken(nextLink: unknown): string | undefined {
  if (typeof nextLink !== 'string' || !nextLink) return undefined;

  // The connector wraps the inner OData query in its `next` parameter.
  try {
    const url = new URL(nextLink, 'https://placeholder.local');
    const next = url.searchParams.get('next');
    if (next) {
      const qIndex = next.indexOf('?');
      const qs = qIndex >= 0 ? next.substring(qIndex + 1) : next;
      const token = new URLSearchParams(qs).get('$skiptoken');
      if (token) return token;
    }
  } catch {
    // Preserve support for direct OData query strings.
  }

  const match = /[?&]\$skiptoken=([^&]+)/i.exec(nextLink);
  if (!match) return undefined;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

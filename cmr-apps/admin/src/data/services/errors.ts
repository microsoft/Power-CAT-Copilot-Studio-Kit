/** Error helpers for the compatibility layer. No SDK imports, so tests can load it. */

/** Error with the HTTP status kept, so ART's error classifier can still read it. */
export class DataverseRequestError extends Error {
  readonly status?: number;
  readonly code?: string;

  constructor(message: string, status?: number, code?: string) {
    super(message);
    this.name = 'DataverseRequestError';
    this.status = status;
    this.code = code;
  }
}

/** The CMR SDK can return a plain error object instead of an Error. */
export function toError(error: unknown): Error {
  if (error instanceof Error) return error;
  if (error && typeof error === 'object') {
    const { message, status, code } = error as { message?: unknown; status?: unknown; code?: unknown };
    const text = typeof message === 'string' && message ? message : JSON.stringify(error);
    return new DataverseRequestError(
      text,
      typeof status === 'number' ? status : undefined,
      typeof code === 'string' ? code : undefined,
    );
  }
  return new Error(error === undefined ? 'The Dataverse request failed.' : String(error));
}

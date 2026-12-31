/**
 * withTimeout - Race a promise against a timeout so React Query queryFns
 * can fail fast (and trip our fallback paths) when the Power Apps SDK
 * call is hanging — typically because we're running locally via
 * `npm run dev:vite` outside the Power Apps host where Dataverse auth
 * never resolves.
 *
 * In the real Power Apps shell the call resolves in well under the
 * timeout and behavior is unchanged.
 */

export class TimeoutError extends Error {
  constructor(ms: number) {
    super(`Operation timed out after ${ms}ms (likely no Dataverse connection).`);
    this.name = "TimeoutError";
  }
}

export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError(ms)), ms);
  });
  return Promise.race([
    promise.finally(() => {
      if (timer) clearTimeout(timer);
    }),
    timeout,
  ]);
}

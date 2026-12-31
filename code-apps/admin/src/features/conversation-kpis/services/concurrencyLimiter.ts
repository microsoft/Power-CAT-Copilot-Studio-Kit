/**
 * Creates a FIFO limiter that runs at most `maxConcurrent` tasks at once.
 * Used to keep parallel Dataverse reads from saturating the Power Apps
 * connector bridge and tripping service-protection throttling.
 */
export function createConcurrencyLimiter(maxConcurrent: number) {
  let active = 0;
  const queue: Array<() => void> = [];

  const startNext = () => {
    if (active >= maxConcurrent) return;
    const start = queue.shift();
    if (!start) return;
    active += 1;
    start();
  };

  return function run<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      queue.push(() => {
        Promise.resolve()
          .then(task)
          .then(resolve, reject)
          .finally(() => {
            active -= 1;
            startNext();
          });
      });
      startNext();
    });
  };
}

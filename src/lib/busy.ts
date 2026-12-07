// Single-flight guard: while one call is running, further calls are ignored.
// A plain closure (not React state) so a fast double tap, which can fire twice
// before React re-renders, still runs the request once.
export function createGuard() {
  let running = false;
  return async function run<T>(fn: () => Promise<T>): Promise<T | undefined> {
    if (running) return undefined;
    running = true;
    try {
      return await fn();
    } finally {
      running = false;
    }
  };
}

type WorkerOptions = {
  intervalMs?: number;
  maxBackoffMs?: number;
  runTimeoutMs?: number;
  random?: () => number;
  logger?: Pick<Console, "warn" | "info">;
};

function errorCode(error: unknown): string {
  const value = error as { code?: unknown; name?: string };
  return (typeof value?.code === "string" ? value.code : value?.name) || "UNKNOWN";
}

/** Schedule after completion, so slow runs cannot overlap or queue interval ticks. */
export function startCleanupWorker(run: (signal: AbortSignal) => Promise<void>, options: WorkerOptions = {}) {
  const interval = options.intervalMs ?? 60_000;
  const maxBackoff = options.maxBackoffMs ?? 15 * 60_000;
  const timeout = options.runTimeoutMs ?? 20_000;
  const random = options.random ?? Math.random;
  const logger = options.logger ?? console;
  let stopped = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | undefined;

  async function tick() {
    controller = new AbortController();
    const active = controller;
    const deadline = setTimeout(() => {
      active.abort(Object.assign(new Error("Cleanup run exceeded its time budget."), { code: "CLEANUP_TIMEOUT" }));
    }, timeout);
    deadline.unref();
    let delay = interval;
    try {
      await run(active.signal);
      if (!stopped && failures) logger.info("Storage cleanup recovered; normal scheduling resumed.");
      failures = 0;
    } catch (error) {
      if (stopped) return;
      failures++;
      const ceiling = Math.min(maxBackoff, interval * 2 ** Math.min(failures, 20));
      // Equal jitter avoids synchronized retries without a tight near-zero loop.
      delay = Math.round(ceiling * (0.5 + random() * 0.5));
      if (failures === 1) logger.warn(`Storage cleanup paused (${errorCode(active.signal.aborted ? active.signal.reason : error)}). Records retained; retrying in ${Math.ceil(delay / 1000)}s with backoff (maximum ${Math.ceil(maxBackoff / 60_000)} minutes).`);
    } finally {
      clearTimeout(deadline);
      controller = undefined;
      if (!stopped) {
        timer = setTimeout(() => { void tick(); }, delay);
        timer.unref();
      }
    }
  }

  void tick();
  return {
    stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      controller?.abort();
    },
  };
}

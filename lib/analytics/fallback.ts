import { bufferedSince } from "@/lib/analytics/buffer";

// Safety net: the process writes its own buffer when the job does not fetch it.
//
// The buffer lives in the memory of one replica, and the job was its only
// consumer. If the job is missing, fails or reaches another replica, the
// pageviews were lost silently (docs/decisions/0036-job-weckt-datenbank.md).

/**
 * Age at which buffered pageviews are written without the job. Longer than the
 * six hours between two flush windows (lib/jobs/tick-plan.ts), so a working job
 * always comes first and the database is not woken an extra time.
 */
export const FALLBACK_AFTER_MS = 7 * 60 * 60 * 1000;

let timer: ReturnType<typeof setTimeout> | null = null;

/** Arms the timer. Without effect while it is already running. */
export function armFallbackFlush(flush: () => Promise<unknown>): void {
  if (timer) return;
  const since = bufferedSince();
  if (since === null) return;

  const delay = Math.max(0, since + FALLBACK_AFTER_MS - Date.now());
  timer = setTimeout(async () => {
    timer = null;
    const oldest = bufferedSince();
    // The job may have emptied the buffer meanwhile; newer entries then wait
    // for their own deadline.
    if (oldest !== null && Date.now() - oldest >= FALLBACK_AFTER_MS) {
      try {
        await flush();
      } catch (error) {
        console.error(
          "[analytics] Seitenaufrufe konnten nicht abgelegt werden:",
          error instanceof Error ? error.message : error,
        );
        // Entries are still buffered: retry after one hour.
        timer = setTimeout(() => {
          timer = null;
          armFallbackFlush(flush);
        }, 60 * 60 * 1000);
        timer.unref?.();
        return;
      }
    }
    armFallbackFlush(flush);
  }, delay);
  // Must not keep the process alive during shutdown.
  timer.unref?.();
}

/** For tests only. */
export function resetFallbackFlush(): void {
  if (timer) clearTimeout(timer);
  timer = null;
}

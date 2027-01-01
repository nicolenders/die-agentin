import { backoffDelay } from "@/lib/startup/migrate-policy";

// Waits until the paused serverless database answers.
//
// The first connection to a paused Azure SQL database only triggers the resume
// and fails itself (error 40613); the instance needs up to a minute. The hourly
// job used to give up on that first error, and by the next tick the database
// was asleep again — so it never published nor stored pageviews
// (docs/decisions/0036-job-weckt-datenbank.md).

/**
 * Retry budget. Covers a slow resume and stays below the 120 s replica timeout
 * of the scheduler job (infra/main.bicep).
 */
export const WAKE_BUDGET_MS = 95_000;

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface WakeOptions {
  budgetMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

/**
 * Runs `probe` (a trivial query) until it succeeds and returns the number of
 * attempts. Every error is retried: a trivial query has no other reason to fail
 * than the connection. Rethrows the last error once the budget is used up.
 */
export async function waitForDatabase(
  probe: () => Promise<unknown>,
  { budgetMs = WAKE_BUDGET_MS, sleep = defaultSleep, now = Date.now }: WakeOptions = {},
): Promise<number> {
  const startedAt = now();
  for (let attempt = 1; ; attempt += 1) {
    try {
      await probe();
      return attempt;
    } catch (error) {
      const delay = backoffDelay(attempt);
      if (now() - startedAt + delay > budgetMs) throw error;
      await sleep(delay);
    }
  }
}

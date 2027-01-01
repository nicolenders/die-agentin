import { describe, it, expect, vi } from "vitest";
import { waitForDatabase, WAKE_BUDGET_MS } from "@/lib/jobs/wake";

/** Virtual clock: sleeping only advances the time. */
function clock() {
  let time = 0;
  return {
    now: () => time,
    sleep: async (ms: number) => {
      time += ms;
    },
  };
}

describe("waitForDatabase", () => {
  it("returns immediately when the database is awake", async () => {
    const sleep = vi.fn();
    expect(await waitForDatabase(async () => 1, { sleep })).toBe(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("survives a resume that takes well over a minute", async () => {
    const c = clock();
    const attempts = await waitForDatabase(async () => {
      if (c.now() < 75_000) throw new Error("40613");
    }, c);
    expect(attempts).toBeGreaterThan(1);
  });

  it("gives up within the budget and reports the cause", async () => {
    const c = clock();
    await expect(
      waitForDatabase(async () => {
        throw new Error("40613");
      }, c),
    ).rejects.toThrow("40613");
    expect(c.now()).toBeLessThanOrEqual(WAKE_BUDGET_MS);
  });
});

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { armFallbackFlush, resetFallbackFlush, FALLBACK_AFTER_MS } from "@/lib/analytics/fallback";
import {
  bufferPageview,
  resetPageviewBuffer,
  takeBufferedPageviews,
} from "@/lib/analytics/buffer";

const HOUR = 60 * 60 * 1000;
const entry = {
  day: new Date("2026-09-10T00:00:00.000Z"),
  path: "/",
  locale: "de",
  section: "home",
  country: "DE",
  visitorHash: "hash",
};

beforeEach(() => {
  vi.useFakeTimers();
  resetPageviewBuffer();
  resetFallbackFlush();
});
afterEach(() => vi.useRealTimers());

describe("armFallbackFlush", () => {
  it("writes the buffer when the job never comes", async () => {
    const flush = vi.fn(async () => takeBufferedPageviews());
    bufferPageview(entry);
    armFallbackFlush(flush);
    await vi.advanceTimersByTimeAsync(FALLBACK_AFTER_MS - 1);
    expect(flush).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(flush).toHaveBeenCalledTimes(1);
  });

  it("stays quiet when the job emptied the buffer, newer entries get their own deadline", async () => {
    const flush = vi.fn(async () => takeBufferedPageviews());
    bufferPageview(entry);
    armFallbackFlush(flush);
    await vi.advanceTimersByTimeAsync(6 * HOUR);
    takeBufferedPageviews(); // the job
    bufferPageview(entry);
    armFallbackFlush(flush);
    await vi.advanceTimersByTimeAsync(HOUR);
    expect(flush).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(6 * HOUR);
    expect(flush).toHaveBeenCalledTimes(1);
  });

  it("retries after an hour when the database stays away", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const flush = vi
      .fn(async (): Promise<unknown> => takeBufferedPageviews())
      .mockRejectedValueOnce(new Error("40613"));
    bufferPageview(entry);
    armFallbackFlush(flush);
    await vi.advanceTimersByTimeAsync(FALLBACK_AFTER_MS);
    expect(flush).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(HOUR + 1);
    expect(flush).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });
});

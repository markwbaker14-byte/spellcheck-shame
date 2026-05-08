import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { TokenBucket } from "../../src/background/tokenBucket";

describe("TokenBucket", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("starts full and drains by 1 per take()", () => {
    const b = new TokenBucket({ capacity: 3, refillIntervalMs: 60_000 });
    expect(b.take()).toBe(true);
    expect(b.take()).toBe(true);
    expect(b.take()).toBe(true);
    expect(b.take()).toBe(false);
  });

  it("refills to full at the next interval", () => {
    const b = new TokenBucket({ capacity: 2, refillIntervalMs: 1000 });
    b.take();
    b.take();
    expect(b.take()).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(b.take()).toBe(true);
    expect(b.take()).toBe(true);
    expect(b.take()).toBe(false);
  });

  it("nextRefillMs decreases as time passes", () => {
    const b = new TokenBucket({ capacity: 1, refillIntervalMs: 1000 });
    b.take();
    expect(b.nextRefillMs()).toBe(1000);
    vi.advanceTimersByTime(400);
    expect(b.nextRefillMs()).toBe(600);
  });

  it("nextRefillMs is 0 when bucket has tokens", () => {
    const b = new TokenBucket({ capacity: 2, refillIntervalMs: 1000 });
    expect(b.nextRefillMs()).toBe(0);
  });
});

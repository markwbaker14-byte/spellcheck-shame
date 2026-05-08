import { describe, it, expect, vi, beforeEach } from "vitest";
import { LanguageToolClient } from "../../src/background/languageToolClient";
import { TokenBucket } from "../../src/background/tokenBucket";

function fetchOk(body: unknown): typeof fetch {
  return vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })) as any;
}
function fetchStatus(status: number): typeof fetch {
  return vi.fn(async () => new Response("", { status })) as any;
}

describe("LanguageToolClient", () => {
  beforeEach(() => vi.useFakeTimers());

  it("returns clean verdict when matches array is empty", async () => {
    const c = new LanguageToolClient({
      bucket: new TokenBucket({ capacity: 5, refillIntervalMs: 60_000 }),
      fetchFn: fetchOk({ matches: [] }),
    });
    const v = await c.check({ text: "Hi.", language: "en-US" });
    expect(v.kind).toBe("clean");
  });

  it("returns dirty verdict with matches", async () => {
    const matches = [{ message: "x", offset: 0, length: 4, replacements: [{ value: "Hello" }], rule: { id: "MORFOLOGIK_RULE_EN_US" } }];
    const c = new LanguageToolClient({
      bucket: new TokenBucket({ capacity: 5, refillIntervalMs: 60_000 }),
      fetchFn: fetchOk({ matches }),
    });
    const v = await c.check({ text: "Hllo.", language: "en-US" });
    expect(v.kind).toBe("dirty");
    if (v.kind === "dirty") expect(v.matches.length).toBe(1);
  });

  it("returns rate-limited verdict when bucket is empty", async () => {
    const bucket = new TokenBucket({ capacity: 1, refillIntervalMs: 60_000 });
    const c = new LanguageToolClient({ bucket, fetchFn: fetchOk({ matches: [] }) });
    await c.check({ text: "Once.", language: "en-US" });
    const v = await c.check({ text: "Twice.", language: "en-US" });
    expect(v.kind).toBe("rate-limited");
  });

  it("returns offline verdict on 429 with retry-after", async () => {
    const c = new LanguageToolClient({
      bucket: new TokenBucket({ capacity: 5, refillIntervalMs: 60_000 }),
      fetchFn: fetchStatus(429),
    });
    const v = await c.check({ text: "Hi.", language: "en-US" });
    expect(v.kind).toBe("offline");
  });

  it("returns dropped verdict on network failure", async () => {
    const c = new LanguageToolClient({
      bucket: new TokenBucket({ capacity: 5, refillIntervalMs: 60_000 }),
      fetchFn: vi.fn(async () => { throw new Error("net"); }) as any,
    });
    const v = await c.check({ text: "Hi.", language: "en-US" });
    expect(v.kind).toBe("dropped");
  });
});

import { describe, it, expect, vi } from "vitest";
import { MemeClient } from "../../src/background/memeClient";

function fetchSequence(...payloads: unknown[]): typeof fetch {
  const queue = [...payloads];
  return vi.fn(async () => {
    const next = queue.shift();
    if (!next) return new Response("", { status: 500 });
    return new Response(JSON.stringify(next), { status: 200 });
  }) as any;
}

describe("MemeClient", () => {
  it("prefetches up to capacity on warm()", async () => {
    const calls: string[] = [];
    const fetchFn = vi.fn(async (url: string) => {
      calls.push(url);
      return new Response(JSON.stringify({ url: `https://img/${calls.length}.jpg` }), { status: 200 });
    }) as any;
    const c = new MemeClient({ capacity: 3, fetchFn, fallbackUrls: [] });
    await c.warm();
    const got = await c.take(3);
    expect(got).toEqual(["https://img/1.jpg", "https://img/2.jpg", "https://img/3.jpg"]);
    expect(calls.length).toBe(3);
  });

  it("falls back to bundled urls when both APIs fail", async () => {
    const fetchFn = vi.fn(async () => new Response("", { status: 500 })) as any;
    const c = new MemeClient({ capacity: 3, fetchFn, fallbackUrls: ["a", "b", "c"] });
    await c.warm();
    const got = await c.take(3);
    expect(got).toEqual(["a", "b", "c"]);
  });

  it("requesting more than queue size triggers immediate refetch", async () => {
    const fetchFn = fetchSequence(
      { url: "u1" }, { url: "u2" }, { url: "u3" },
      { url: "u4" }, { url: "u5" }
    );
    const c = new MemeClient({ capacity: 3, fetchFn, fallbackUrls: ["fb"] });
    await c.warm();
    const got = await c.take(5);
    expect(got.length).toBe(5);
  });
});

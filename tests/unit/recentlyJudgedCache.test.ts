import { describe, it, expect } from "vitest";
import { RecentlyJudgedCache } from "../../src/content/recentlyJudgedCache";

describe("RecentlyJudgedCache", () => {
  it("normalizes whitespace and case for the key", () => {
    const c = new RecentlyJudgedCache(10);
    c.remember("Hello   World.");
    expect(c.has("hello world.")).toBe(true);
    expect(c.has("HELLO  WORLD.")).toBe(true);
  });

  it("misses when content differs", () => {
    const c = new RecentlyJudgedCache(10);
    c.remember("Hello world.");
    expect(c.has("Goodbye world.")).toBe(false);
  });

  it("evicts least-recently-used when over capacity", () => {
    const c = new RecentlyJudgedCache(2);
    c.remember("a");
    c.remember("b");
    c.remember("c"); // evicts "a"
    expect(c.has("a")).toBe(false);
    expect(c.has("b")).toBe(true);
    expect(c.has("c")).toBe(true);
  });

  it("touching via has() refreshes recency", () => {
    const c = new RecentlyJudgedCache(2);
    c.remember("a");
    c.remember("b");
    c.has("a"); // refresh a
    c.remember("c"); // should evict b, not a
    expect(c.has("a")).toBe(true);
    expect(c.has("b")).toBe(false);
  });
});

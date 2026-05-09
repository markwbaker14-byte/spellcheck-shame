import { describe, it, expect, vi, beforeEach } from "vitest";
import { installChromeStorageMock } from "../test-utils/chromeMock";

import { LanguageToolClient } from "../../src/background/languageToolClient";
import { MemeClient } from "../../src/background/memeClient";
import { TokenBucket } from "../../src/background/tokenBucket";
import { SettingsStore } from "../../src/background/settingsStore";
import { DEFAULT_SETTINGS } from "../../src/shared/constants";
import type { Verdict } from "../../src/shared/types";

describe("messaging contract", () => {
  beforeEach(() => installChromeStorageMock());

  it("CHECK_SENTENCE → clean verdict for clean text", async () => {
    const ltFetch = vi.fn(async () => new Response(JSON.stringify({ matches: [] }), { status: 200 })) as any;
    const lt = new LanguageToolClient({
      bucket: new TokenBucket({ capacity: 5, refillIntervalMs: 60_000 }),
      fetchFn: ltFetch,
    });
    const v: Verdict = await lt.check({ text: "Hello world.", language: "en-US" });
    expect(v.kind).toBe("clean");
    expect(ltFetch).toHaveBeenCalledTimes(1);
  });

  it("GET_MEMES returns URLs from queue", async () => {
    const memeFetch = vi.fn(async () => new Response(JSON.stringify({ url: "https://m/1.jpg" }), { status: 200 })) as any;
    const m = new MemeClient({ capacity: 3, fetchFn: memeFetch, fallbackUrls: [] });
    await m.warm();
    const urls = await m.take(2);
    expect(urls.length).toBe(2);
    expect(urls[0]).toMatch(/^https:\/\//);
  });

  it("GET_SETTINGS returns DEFAULT_SETTINGS when no overrides", async () => {
    const s = new SettingsStore();
    expect(await s.get()).toEqual(DEFAULT_SETTINGS);
  });
});

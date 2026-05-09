import type { LTMatch, Verdict } from "../shared/types";
import { LT_ENDPOINT, LT_DISABLED_RULES } from "../shared/constants";
import type { TokenBucket } from "./tokenBucket";

export interface LanguageToolClientOptions {
  bucket: TokenBucket;
  fetchFn?: typeof fetch;
}

export interface CheckRequest {
  text: string;
  language: "en-US" | "en-GB";
  signal?: AbortSignal;
}

export class LanguageToolClient {
  private backoffUntil = 0;
  private backoffStreak = 0;
  private readonly fetchFn: typeof fetch;

  constructor(private readonly opts: LanguageToolClientOptions) {
    this.fetchFn = opts.fetchFn ?? globalThis.fetch.bind(globalThis);
  }

  async check(req: CheckRequest): Promise<Verdict> {
    const now = Date.now();
    if (now < this.backoffUntil) {
      return { kind: "offline", retriesInMs: this.backoffUntil - now };
    }
    if (!this.opts.bucket.take()) {
      return { kind: "rate-limited", resumesInMs: this.opts.bucket.nextRefillMs() };
    }

    try {
      const body = new URLSearchParams({
        text: req.text,
        language: req.language,
        disabledRules: LT_DISABLED_RULES.join(","),
      });
      const res = await this.fetchFn(LT_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
        signal: req.signal,
      });
      if (res.status === 429 || (res.status >= 500 && res.status < 600)) {
        this.backoffStreak = Math.min(3, this.backoffStreak + 1);
        const wait = 2000 * 2 ** (this.backoffStreak - 1);
        this.backoffUntil = Date.now() + wait;
        return { kind: "offline", retriesInMs: wait };
      }
      if (!res.ok) return { kind: "dropped" };
      const json = (await res.json()) as { matches: LTMatch[] };
      this.backoffStreak = 0;
      if (!json.matches || json.matches.length === 0) {
        return { kind: "clean", sentence: req.text };
      }
      return { kind: "dirty", sentence: req.text, matches: json.matches };
    } catch {
      return { kind: "dropped" };
    }
  }
}

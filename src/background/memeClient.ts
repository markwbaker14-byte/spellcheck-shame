import { MEME_API_PRIMARY, MEME_API_FALLBACK } from "../shared/constants";

export interface MemeClientOptions {
  capacity: number;
  fetchFn?: typeof fetch;
  fallbackUrls: string[];
}

export class MemeClient {
  private queue: string[] = [];
  private readonly fetchFn: typeof fetch;

  constructor(private readonly opts: MemeClientOptions) {
    this.fetchFn = opts.fetchFn ?? globalThis.fetch.bind(globalThis);
  }

  private async fetchOne(): Promise<string | null> {
    try {
      const r = await this.fetchFn(MEME_API_PRIMARY);
      if (r.ok) {
        const j = (await r.json()) as { url?: string };
        if (j.url) return j.url;
      }
    } catch { /* fall through */ }
    try {
      const r = await this.fetchFn(MEME_API_FALLBACK);
      if (r.ok) {
        const j = (await r.json()) as { data?: { memes?: { url?: string }[] } };
        const memes = j.data?.memes ?? [];
        const m = memes[Math.floor(Math.random() * memes.length)];
        if (m?.url) return m.url;
      }
    } catch { /* fall through */ }
    return null;
  }

  async warm(): Promise<void> {
    while (this.queue.length < this.opts.capacity) {
      const url = await this.fetchOne();
      if (url) this.queue.push(url);
      else break;
    }
    if (this.queue.length === 0 && this.opts.fallbackUrls.length > 0) {
      this.queue.push(...this.opts.fallbackUrls);
    }
  }

  async take(n: number): Promise<string[]> {
    const out: string[] = [];
    while (out.length < n && this.queue.length > 0) out.push(this.queue.shift()!);
    while (out.length < n) {
      const url = await this.fetchOne();
      if (url) out.push(url);
      else if (this.opts.fallbackUrls.length > 0) {
        out.push(this.opts.fallbackUrls[out.length % this.opts.fallbackUrls.length]!);
      } else break;
    }
    if (this.queue.length < this.opts.capacity) {
      setTimeout(() => { void this.warm(); }, 0);
    }
    return out;
  }
}

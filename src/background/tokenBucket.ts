export interface TokenBucketOptions {
  capacity: number;
  refillIntervalMs: number;
  now?: () => number;
}

export class TokenBucket {
  private tokens: number;
  private windowStart: number;
  private readonly capacity: number;
  private readonly intervalMs: number;
  private readonly now: () => number;

  constructor(opts: TokenBucketOptions) {
    this.capacity = opts.capacity;
    this.intervalMs = opts.refillIntervalMs;
    this.now = opts.now ?? (() => Date.now());
    this.tokens = opts.capacity;
    this.windowStart = this.now();
  }

  private refillIfDue(): void {
    const elapsed = this.now() - this.windowStart;
    if (elapsed >= this.intervalMs) {
      this.tokens = this.capacity;
      this.windowStart = this.now();
    }
  }

  take(): boolean {
    this.refillIfDue();
    if (this.tokens <= 0) return false;
    this.tokens -= 1;
    return true;
  }

  nextRefillMs(): number {
    this.refillIfDue();
    if (this.tokens > 0) return 0;
    return Math.max(0, this.intervalMs - (this.now() - this.windowStart));
  }
}

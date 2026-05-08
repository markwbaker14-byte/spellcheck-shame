export class RecentlyJudgedCache {
  private map = new Map<string, true>();
  constructor(private readonly capacity: number) {}

  private key(text: string): string {
    return text.replace(/\s+/g, " ").trim().toLowerCase();
  }

  remember(text: string): void {
    const k = this.key(text);
    if (this.map.has(k)) this.map.delete(k);
    this.map.set(k, true);
    while (this.map.size > this.capacity) {
      const oldest = this.map.keys().next().value!;
      this.map.delete(oldest);
    }
  }

  has(text: string): boolean {
    const k = this.key(text);
    if (!this.map.has(k)) return false;
    this.map.delete(k);
    this.map.set(k, true);
    return true;
  }
}

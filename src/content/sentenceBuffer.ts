const SENTENCE_RE = /([^.!?\n]+[.!?]+|[^\n]+\n)/g;

export class SentenceBuffer {
  private text = "";
  private offset = 0;

  setText(value: string): void {
    if (!value.startsWith(this.text.slice(0, this.offset))) {
      this.offset = 0;
    }
    this.text = value;
  }

  drainFinished(): string[] {
    const region = this.text.slice(this.offset);
    const sentences: string[] = [];
    SENTENCE_RE.lastIndex = 0;
    let lastEnd = 0;
    for (const m of region.matchAll(SENTENCE_RE)) {
      const raw = m[0];
      const trimmed = raw.trim();
      if (trimmed) sentences.push(trimmed);
      lastEnd = (m.index ?? 0) + raw.length;
    }
    this.offset += lastEnd;
    return sentences;
  }

  fragment(): string {
    return this.text.slice(this.offset).trim();
  }
}

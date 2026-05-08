# Spellcheck Shame Extension Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Chrome Manifest V3 extension that watches text input on every site, checks completed sentences against LanguageTool, plays a DING + tiny celebration on a clean sentence, and triggers a full-screen meme spray on a dirty sentence that locks the field until the user retypes the sentence cleanly (or types a safe word).

**Architecture:** Content script (per tab) handles DOM watching, sentence buffering, overlay/audio rendering. Background service worker handles all outbound API calls (LanguageTool, meme API), rate limiting via token bucket, prefetch caches, and shared settings. Communication via `chrome.runtime` messaging.

**Tech Stack:**
- TypeScript + Vite + `@crxjs/vite-plugin` (Manifest V3 hot-reload dev)
- Vitest + jsdom (unit + integration)
- Playwright (E2E with extension loaded in real Chromium); fetch mocking via Playwright's `route` API
- ESLint + Prettier

---

## File structure

```
spellcheck-extension/
├── package.json
├── tsconfig.json
├── vite.config.ts
├── vitest.config.ts
├── playwright.config.ts
├── .gitignore                                  # already exists
├── README.md
├── PRIVACY.md
│
├── src/
│   ├── manifest.json
│   │
│   ├── shared/
│   │   ├── types.ts                            # Settings, LTMatch, Verdict, Message types
│   │   └── constants.ts                        # default settings, rule IDs, debounce ms
│   │
│   ├── content/
│   │   ├── main.ts                             # entry: input watcher, message dispatcher
│   │   ├── sentenceBuffer.ts                   # per-field buffer + sentence splitting
│   │   ├── recentlyJudgedCache.ts              # LRU per field
│   │   ├── fieldEligibility.ts                 # skip rules + mutation observer
│   │   ├── overlay.ts                          # nuclear meme spray UI (Shadow DOM)
│   │   ├── celebration.ts                      # Nice ✨ chip + confetti
│   │   ├── toast.ts                            # rate-limit / outage toasts
│   │   ├── audio.ts                            # HTMLAudioElement pool
│   │   ├── frameworkWrite.ts                   # framework-aware sentence write
│   │   └── safeWord.ts                         # safe-word matcher
│   │
│   ├── background/
│   │   ├── service_worker.ts                   # entry, message router
│   │   ├── languageToolClient.ts               # LT API wrapper, AbortController per tab
│   │   ├── memeClient.ts                       # meme API + prefetch queue
│   │   ├── tokenBucket.ts                      # rate limiter
│   │   └── settingsStore.ts                    # chrome.storage wrapper
│   │
│   ├── popup/
│   │   ├── index.html
│   │   ├── popup.ts
│   │   └── popup.css
│   │
│   └── options/
│       ├── index.html
│       ├── options.ts
│       └── options.css
│
├── public/
│   ├── icons/                                  # 16/48/128 px, three states
│   ├── sounds/                                 # ding.mp3, cheer.mp3
│   └── memes/                                  # bundled fallback memes (6)
│
└── tests/
    ├── unit/
    │   ├── sentenceBuffer.test.ts
    │   ├── recentlyJudgedCache.test.ts
    │   ├── tokenBucket.test.ts
    │   ├── fieldEligibility.test.ts
    │   ├── safeWord.test.ts
    │   ├── languageToolClient.test.ts
    │   ├── memeClient.test.ts
    │   └── settingsStore.test.ts
    ├── integration/
    │   └── messaging.test.ts
    └── e2e/
        ├── fixtures/
        │   ├── plain.html
        │   ├── contenteditable.html
        │   ├── password.html
        │   └── codemirror.html
        ├── happy-path.spec.ts
        ├── mistake-path.spec.ts
        ├── kill-switch.spec.ts
        ├── rate-limit.spec.ts
        └── field-skip.spec.ts
```

---

## Phase 1 — Project scaffold + pure utilities (Tasks 1–7)

### Task 1: Scaffold the project

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `src/manifest.json`, `src/content/main.ts` (stub), `src/background/service_worker.ts` (stub), `README.md`

- [ ] **Step 1: Initialize npm and install dependencies**

Run from project root:
```bash
npm init -y
npm install --save-dev typescript@^5.5.0 vite@^5.4.0 @crxjs/vite-plugin@^2.0.0-beta.25 \
  vitest@^2.1.0 @vitest/ui@^2.1.0 jsdom@^25.0.0 \
  @playwright/test@^1.48.0 \
  @types/chrome@^0.0.275 \
  eslint@^9.13.0 @typescript-eslint/parser@^8.12.0 @typescript-eslint/eslint-plugin@^8.12.0 \
  prettier@^3.3.3
```

- [ ] **Step 2: Write `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "types": ["chrome", "vite/client", "vitest/globals"],
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "esModuleInterop": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "skipLibCheck": true,
    "noEmit": true
  },
  "include": ["src/**/*", "tests/**/*"]
}
```

- [ ] **Step 3: Write `vite.config.ts`**

```ts
import { defineConfig } from "vite";
import { crx } from "@crxjs/vite-plugin";
import manifest from "./src/manifest.json";

export default defineConfig({
  plugins: [crx({ manifest })],
  build: { outDir: "dist", emptyOutDir: true },
});
```

- [ ] **Step 4: Write `vitest.config.ts`**

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    globals: true,
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
  },
});
```

- [ ] **Step 5: Write `src/manifest.json`**

```json
{
  "manifest_version": 3,
  "name": "Spellcheck Shame",
  "version": "0.1.0",
  "description": "Get cheered for clean sentences. Get meme-sprayed for typos.",
  "icons": {
    "16": "icons/icon-16.png",
    "48": "icons/icon-48.png",
    "128": "icons/icon-128.png"
  },
  "action": {
    "default_popup": "src/popup/index.html",
    "default_icon": {
      "16": "icons/icon-16.png",
      "48": "icons/icon-48.png"
    }
  },
  "options_page": "src/options/index.html",
  "background": {
    "service_worker": "src/background/service_worker.ts",
    "type": "module"
  },
  "content_scripts": [
    {
      "matches": ["<all_urls>"],
      "js": ["src/content/main.ts"],
      "run_at": "document_idle"
    }
  ],
  "permissions": ["storage"],
  "host_permissions": ["<all_urls>"],
  "commands": {
    "panic-mute": {
      "suggested_key": { "default": "Ctrl+Shift+U", "mac": "Command+Shift+U" },
      "description": "Mute Spellcheck Shame on the active site for the session"
    }
  },
  "web_accessible_resources": [
    { "resources": ["sounds/*", "memes/*"], "matches": ["<all_urls>"] }
  ]
}
```

- [ ] **Step 6: Write stubs for content + service worker so build succeeds**

`src/content/main.ts`:
```ts
console.log("[spellcheck-shame] content script loaded");
```

`src/background/service_worker.ts`:
```ts
console.log("[spellcheck-shame] service worker loaded");
```

- [ ] **Step 7: Add scripts to `package.json`**

Edit `package.json` to add:
```json
{
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "test": "vitest run",
    "test:watch": "vitest",
    "test:e2e": "playwright test",
    "lint": "eslint src tests",
    "typecheck": "tsc --noEmit"
  }
}
```

- [ ] **Step 8: Run typecheck and build to verify scaffolding**

```bash
npm run typecheck
npm run build
```
Expected: both succeed; `dist/` contains a built extension.

- [ ] **Step 9: Commit**

```bash
git add -A && git commit -m "Scaffold Vite + crxjs MV3 extension"
```

---

### Task 2: Token bucket rate limiter

**Files:**
- Create: `src/background/tokenBucket.ts`
- Test: `tests/unit/tokenBucket.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/unit/tokenBucket.test.ts`:
```ts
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
    b.take(); b.take();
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
```

- [ ] **Step 2: Run test, expect failure**

```bash
npm test -- tokenBucket
```
Expected: FAIL — `TokenBucket` not found.

- [ ] **Step 3: Implement `tokenBucket.ts`**

`src/background/tokenBucket.ts`:
```ts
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
```

- [ ] **Step 4: Run test, expect pass**

```bash
npm test -- tokenBucket
```
Expected: PASS, 4 tests.

- [ ] **Step 5: Commit**

```bash
git add src/background/tokenBucket.ts tests/unit/tokenBucket.test.ts
git commit -m "Add token-bucket rate limiter"
```

---

### Task 3: Recently-judged LRU cache

**Files:**
- Create: `src/content/recentlyJudgedCache.ts`
- Test: `tests/unit/recentlyJudgedCache.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/unit/recentlyJudgedCache.test.ts`:
```ts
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
```

- [ ] **Step 2: Run test, expect failure**

```bash
npm test -- recentlyJudged
```
Expected: FAIL.

- [ ] **Step 3: Implement `recentlyJudgedCache.ts`**

`src/content/recentlyJudgedCache.ts`:
```ts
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
    // Refresh recency.
    this.map.delete(k);
    this.map.set(k, true);
    return true;
  }
}
```

- [ ] **Step 4: Run test, expect pass**

```bash
npm test -- recentlyJudged
```
Expected: PASS, 4 tests.

- [ ] **Step 5: Commit**

```bash
git add src/content/recentlyJudgedCache.ts tests/unit/recentlyJudgedCache.test.ts
git commit -m "Add recently-judged LRU cache"
```

---

### Task 4: Sentence buffer + splitter

**Files:**
- Create: `src/content/sentenceBuffer.ts`
- Test: `tests/unit/sentenceBuffer.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/unit/sentenceBuffer.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { SentenceBuffer } from "../../src/content/sentenceBuffer";

describe("SentenceBuffer", () => {
  it("returns finished sentences and keeps the trailing fragment", () => {
    const b = new SentenceBuffer();
    b.setText("Hello world. How are you? I am writing a thi");
    const finished = b.drainFinished();
    expect(finished).toEqual(["Hello world.", "How are you?"]);
    expect(b.fragment()).toBe("I am writing a thi");
  });

  it("recognizes hard newlines as sentence endings", () => {
    const b = new SentenceBuffer();
    b.setText("First line\nSecond unfinished");
    expect(b.drainFinished()).toEqual(["First line"]);
    expect(b.fragment()).toBe("Second unfinished");
  });

  it("never returns the same finished sentence twice", () => {
    const b = new SentenceBuffer();
    b.setText("Hello world.");
    expect(b.drainFinished()).toEqual(["Hello world."]);
    b.setText("Hello world. New stuff.");
    expect(b.drainFinished()).toEqual(["New stuff."]);
  });

  it("handles ! and ? terminators", () => {
    const b = new SentenceBuffer();
    b.setText("Wow! Really? Maybe");
    expect(b.drainFinished()).toEqual(["Wow!", "Really?"]);
  });

  it("trims whitespace on returned sentences", () => {
    const b = new SentenceBuffer();
    b.setText("   Hello.   World.   ");
    expect(b.drainFinished()).toEqual(["Hello.", "World."]);
  });

  it("returns empty when no terminator is present", () => {
    const b = new SentenceBuffer();
    b.setText("Just typing");
    expect(b.drainFinished()).toEqual([]);
    expect(b.fragment()).toBe("Just typing");
  });
});
```

- [ ] **Step 2: Run test, expect failure**

```bash
npm test -- sentenceBuffer
```

- [ ] **Step 3: Implement `sentenceBuffer.ts`**

`src/content/sentenceBuffer.ts`:
```ts
const SENTENCE_RE = /([^.!?\n]+[.!?]+|[^\n]+\n)/g;

export class SentenceBuffer {
  private text = "";
  private offset = 0; // index into `text` of where unprocessed data begins

  setText(value: string): void {
    if (!value.startsWith(this.text.slice(0, this.offset))) {
      // Field was cleared or rewritten before our processed prefix —
      // reset and re-scan from the start.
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
```

- [ ] **Step 4: Run test, expect pass**

```bash
npm test -- sentenceBuffer
```

- [ ] **Step 5: Commit**

```bash
git add src/content/sentenceBuffer.ts tests/unit/sentenceBuffer.test.ts
git commit -m "Add per-field sentence buffer"
```

---

### Task 5: Field eligibility rules

**Files:**
- Create: `src/content/fieldEligibility.ts`
- Test: `tests/unit/fieldEligibility.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/unit/fieldEligibility.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { isEligible } from "../../src/content/fieldEligibility";

function el(html: string): HTMLElement {
  const div = document.createElement("div");
  div.innerHTML = html.trim();
  return div.firstElementChild as HTMLElement;
}

describe("isEligible", () => {
  it("eligible: plain textarea", () => {
    expect(isEligible(el(`<textarea></textarea>`))).toBe(true);
  });
  it("eligible: input type=text", () => {
    expect(isEligible(el(`<input type="text">`))).toBe(true);
  });
  it("eligible: input with no type (defaults to text)", () => {
    expect(isEligible(el(`<input>`))).toBe(true);
  });
  it("eligible: contenteditable=true", () => {
    expect(isEligible(el(`<div contenteditable="true"></div>`))).toBe(true);
  });
  it("rejects password input", () => {
    expect(isEligible(el(`<input type="password">`))).toBe(false);
  });
  it.each(["email", "url", "number", "tel", "search", "hidden"])(
    "rejects input type=%s",
    (type) => {
      expect(isEligible(el(`<input type="${type}">`))).toBe(false);
    }
  );
  it("rejects input with autocomplete=cc-number", () => {
    expect(isEligible(el(`<input type="text" autocomplete="cc-number">`))).toBe(false);
  });
  it("rejects input with autocomplete containing one-time-code", () => {
    expect(isEligible(el(`<input type="text" autocomplete="one-time-code">`))).toBe(false);
  });
  it("rejects fields with sensitive aria-label", () => {
    expect(isEligible(el(`<input aria-label="Card CVV">`))).toBe(false);
    expect(isEligible(el(`<input aria-label="OTP code">`))).toBe(false);
    expect(isEligible(el(`<input aria-label="Your password please">`))).toBe(false);
  });
  it("rejects fields inside known code editors", () => {
    const wrapper = el(`<div class="cm-content"><div contenteditable="true"></div></div>`);
    expect(isEligible(wrapper.firstElementChild as HTMLElement)).toBe(false);
  });
  it("rejects fields with explicit opt-out attribute", () => {
    expect(isEligible(el(`<textarea data-spellcheck-shame="off"></textarea>`))).toBe(false);
  });
});
```

- [ ] **Step 2: Run test, expect failure**

```bash
npm test -- fieldEligibility
```

- [ ] **Step 3: Implement `fieldEligibility.ts`**

`src/content/fieldEligibility.ts`:
```ts
const SKIPPED_INPUT_TYPES = new Set(["password", "email", "url", "number", "tel", "search", "hidden"]);
const SKIPPED_AUTOCOMPLETE = /(?:^|\s)(?:password|cc-|one-time-code)/i;
const SENSITIVE_LABEL = /password|otp|2fa|cvv|card.*number/i;
const CODE_EDITOR_SELECTORS = [".cm-content", ".monaco-editor", ".ace_editor"];

export function isEligible(el: Element | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;

  if (el.dataset.spellcheckShame === "off") return false;

  if (el instanceof HTMLInputElement) {
    if (SKIPPED_INPUT_TYPES.has(el.type.toLowerCase())) return false;
    const ac = el.getAttribute("autocomplete");
    if (ac && SKIPPED_AUTOCOMPLETE.test(ac)) return false;
  } else if (el instanceof HTMLTextAreaElement) {
    // OK
  } else if (el.isContentEditable) {
    // OK
  } else {
    return false;
  }

  const label = el.getAttribute("aria-label");
  if (label && SENSITIVE_LABEL.test(label)) return false;

  for (const sel of CODE_EDITOR_SELECTORS) {
    if (el.closest(sel)) return false;
  }

  return true;
}
```

- [ ] **Step 4: Run test, expect pass**

```bash
npm test -- fieldEligibility
```

- [ ] **Step 5: Commit**

```bash
git add src/content/fieldEligibility.ts tests/unit/fieldEligibility.test.ts
git commit -m "Add field eligibility rules"
```

---

### Task 6: Safe-word matcher

**Files:**
- Create: `src/content/safeWord.ts`
- Test: `tests/unit/safeWord.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/unit/safeWord.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { matchesSafeWord } from "../../src/content/safeWord";

describe("matchesSafeWord", () => {
  it("matches case-insensitively", () => {
    expect(matchesSafeWord("uncle", "uncle")).toBe(true);
    expect(matchesSafeWord("UNCLE", "uncle")).toBe(true);
    expect(matchesSafeWord("Uncle", "uncle")).toBe(true);
  });
  it("tolerates surrounding whitespace", () => {
    expect(matchesSafeWord("  uncle  ", "uncle")).toBe(true);
    expect(matchesSafeWord("\nuncle\n", "uncle")).toBe(true);
  });
  it("rejects when safe word is part of a longer string", () => {
    expect(matchesSafeWord("uncle phil", "uncle")).toBe(false);
    expect(matchesSafeWord("the uncle", "uncle")).toBe(false);
  });
  it("rejects empty input regardless of safe word", () => {
    expect(matchesSafeWord("", "uncle")).toBe(false);
    expect(matchesSafeWord("   ", "uncle")).toBe(false);
  });
});
```

- [ ] **Step 2: Run test, expect failure**

```bash
npm test -- safeWord
```

- [ ] **Step 3: Implement `safeWord.ts`**

`src/content/safeWord.ts`:
```ts
export function matchesSafeWord(input: string, safeWord: string): boolean {
  return input.trim().toLowerCase() === safeWord.trim().toLowerCase() && safeWord.trim().length > 0;
}
```

- [ ] **Step 4: Run test, expect pass**

```bash
npm test -- safeWord
```

- [ ] **Step 5: Commit**

```bash
git add src/content/safeWord.ts tests/unit/safeWord.test.ts
git commit -m "Add safe-word matcher"
```

---

### Task 7: Shared types and constants

**Files:**
- Create: `src/shared/types.ts`, `src/shared/constants.ts`

- [ ] **Step 1: Write `src/shared/types.ts`**

```ts
// LanguageTool match shape (subset we care about).
export interface LTMatch {
  message: string;
  shortMessage?: string;
  offset: number;
  length: number;
  replacements: { value: string }[];
  rule: { id: string; category?: { id: string; name?: string } };
}

// Verdict the service worker returns to a content script for a sentence.
export type Verdict =
  | { kind: "clean"; sentence: string }
  | { kind: "dirty"; sentence: string; matches: LTMatch[] }
  | { kind: "rate-limited"; resumesInMs: number }
  | { kind: "offline"; retriesInMs: number }
  | { kind: "dropped" }; // generic non-actionable drop

// Mode of the per-site list.
export type ListMode = "denylist" | "allowlist";

export interface Settings {
  enabled: boolean;
  mode: ListMode;
  denylist: string[]; // hostnames, lowercased, no port
  allowlist: string[];
  language: "en-US" | "en-GB";
  volume: number; // 0..1
  muted: boolean;
  safeWord: string;
}

// Messages content -> service worker
export type ToServiceWorker =
  | { type: "CHECK_SENTENCE"; sentence: string; tabId?: number; requestId: number }
  | { type: "GET_MEMES"; count: number }
  | { type: "GET_SETTINGS" }
  | { type: "MUTE_HOSTNAME_SESSION"; hostname: string };

// Messages service worker -> content
export type ToContent =
  | { type: "VERDICT"; requestId: number; verdict: Verdict }
  | { type: "MEMES"; urls: string[] }
  | { type: "SETTINGS"; settings: Settings }
  | { type: "SETTINGS_CHANGED"; settings: Settings };
```

- [ ] **Step 2: Write `src/shared/constants.ts`**

```ts
import type { Settings } from "./types";

export const IDLE_DEBOUNCE_MS = 800;
export const MIRROR_DEBOUNCE_MS = 400;
export const SENTENCE_LRU_PER_FIELD = 50;
export const MIN_FIELD_CHARS_BEFORE_CHECK = 10;

export const LT_TOKENS_PER_MINUTE = 20;
export const LT_REFILL_MS = 60_000;

export const MEME_QUEUE_SIZE = 12;
export const SPRAY_MEME_COUNT_MIN = 8;
export const SPRAY_MEME_COUNT_MAX = 12;

export const DING_COOLDOWN_MS = 1500;

export const LT_ENDPOINT = "https://api.languagetool.org/v2/check";
export const MEME_API_PRIMARY = "https://meme-api.com/gimme";
export const MEME_API_FALLBACK = "https://api.imgflip.com/get_memes";

export const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  mode: "denylist",
  denylist: [],
  allowlist: [],
  language: "en-US",
  volume: 0.7,
  muted: false,
  safeWord: "uncle",
};

// LanguageTool style-rule IDs we disable to keep checks focused on
// spelling + structural grammar, not style nitpicks.
export const LT_DISABLED_RULES = [
  "WORDINESS",
  "REDUNDANCY",
  "STYLE",
  "PASSIVE_VOICE_SIMPLE",
  "EN_QUOTES",
];
```

- [ ] **Step 3: Run typecheck**

```bash
npm run typecheck
```
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add src/shared/
git commit -m "Add shared types and constants"
```

---

## Phase 2 — Service worker (Tasks 8–12)

### Task 8: Settings store

**Files:**
- Create: `src/background/settingsStore.ts`
- Test: `tests/unit/settingsStore.test.ts`

- [ ] **Step 1: Write a tiny `chrome.storage` mock helper**

`tests/test-utils/chromeMock.ts`:
```ts
type Listener = (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => void;

export function installChromeStorageMock() {
  const stores: Record<string, Record<string, unknown>> = { sync: {}, session: {} };
  const listeners: Listener[] = [];
  const make = (areaName: "sync" | "session") => ({
    get: (keys: string | string[] | null, cb?: (items: Record<string, unknown>) => void) => {
      const keyList = keys === null ? Object.keys(stores[areaName]) : Array.isArray(keys) ? keys : [keys];
      const out: Record<string, unknown> = {};
      for (const k of keyList) if (k in stores[areaName]) out[k] = stores[areaName][k];
      cb?.(out);
      return Promise.resolve(out);
    },
    set: (items: Record<string, unknown>, cb?: () => void) => {
      const changes: Record<string, chrome.storage.StorageChange> = {};
      for (const [k, v] of Object.entries(items)) {
        changes[k] = { oldValue: stores[areaName][k], newValue: v };
        stores[areaName][k] = v;
      }
      listeners.forEach((l) => l(changes, areaName));
      cb?.();
      return Promise.resolve();
    },
    remove: (keys: string | string[], cb?: () => void) => {
      const keyList = Array.isArray(keys) ? keys : [keys];
      const changes: Record<string, chrome.storage.StorageChange> = {};
      for (const k of keyList) {
        changes[k] = { oldValue: stores[areaName][k], newValue: undefined };
        delete stores[areaName][k];
      }
      listeners.forEach((l) => l(changes, areaName));
      cb?.();
      return Promise.resolve();
    },
  });
  (globalThis as any).chrome = {
    storage: {
      sync: make("sync"),
      session: make("session"),
      onChanged: { addListener: (l: Listener) => listeners.push(l) },
    },
  };
  return { stores, reset: () => { stores.sync = {}; stores.session = {}; listeners.length = 0; } };
}
```

- [ ] **Step 2: Write the failing test**

`tests/unit/settingsStore.test.ts`:
```ts
import { describe, it, expect, beforeEach } from "vitest";
import { installChromeStorageMock } from "../test-utils/chromeMock";
import { SettingsStore } from "../../src/background/settingsStore";
import { DEFAULT_SETTINGS } from "../../src/shared/constants";

describe("SettingsStore", () => {
  beforeEach(() => installChromeStorageMock());

  it("returns defaults when storage is empty", async () => {
    const s = new SettingsStore();
    expect(await s.get()).toEqual(DEFAULT_SETTINGS);
  });

  it("merges saved settings over defaults", async () => {
    await chrome.storage.sync.set({ settings: { language: "en-GB", muted: true } });
    const s = new SettingsStore();
    const result = await s.get();
    expect(result.language).toBe("en-GB");
    expect(result.muted).toBe(true);
    expect(result.enabled).toBe(true); // default still applies
  });

  it("isMutedFor returns true for hostnames in session denylist", async () => {
    await chrome.storage.session.set({ sessionMuted: ["twitter.com"] });
    const s = new SettingsStore();
    expect(await s.isMutedFor("twitter.com")).toBe(true);
    expect(await s.isMutedFor("github.com")).toBe(false);
  });

  it("muteHostnameForSession adds to session list", async () => {
    const s = new SettingsStore();
    await s.muteHostnameForSession("example.com");
    expect(await s.isMutedFor("example.com")).toBe(true);
  });

  it("respects allowlist mode", async () => {
    await chrome.storage.sync.set({
      settings: { ...DEFAULT_SETTINGS, mode: "allowlist", allowlist: ["mail.com"] },
    });
    const s = new SettingsStore();
    expect(await s.shouldRunOn("mail.com")).toBe(true);
    expect(await s.shouldRunOn("twitter.com")).toBe(false);
  });

  it("respects denylist mode", async () => {
    await chrome.storage.sync.set({
      settings: { ...DEFAULT_SETTINGS, mode: "denylist", denylist: ["twitter.com"] },
    });
    const s = new SettingsStore();
    expect(await s.shouldRunOn("twitter.com")).toBe(false);
    expect(await s.shouldRunOn("github.com")).toBe(true);
  });
});
```

- [ ] **Step 3: Run test, expect failure**

```bash
npm test -- settingsStore
```

- [ ] **Step 4: Implement `settingsStore.ts`**

`src/background/settingsStore.ts`:
```ts
import { DEFAULT_SETTINGS } from "../shared/constants";
import type { Settings } from "../shared/types";

export class SettingsStore {
  async get(): Promise<Settings> {
    const { settings } = await chrome.storage.sync.get("settings");
    return { ...DEFAULT_SETTINGS, ...(settings ?? {}) };
  }

  async set(patch: Partial<Settings>): Promise<Settings> {
    const next = { ...(await this.get()), ...patch };
    await chrome.storage.sync.set({ settings: next });
    return next;
  }

  private async sessionMuted(): Promise<string[]> {
    const { sessionMuted } = await chrome.storage.session.get("sessionMuted");
    return (sessionMuted ?? []) as string[];
  }

  async isMutedFor(hostname: string): Promise<boolean> {
    return (await this.sessionMuted()).includes(hostname.toLowerCase());
  }

  async muteHostnameForSession(hostname: string): Promise<void> {
    const current = await this.sessionMuted();
    const h = hostname.toLowerCase();
    if (!current.includes(h)) {
      await chrome.storage.session.set({ sessionMuted: [...current, h] });
    }
  }

  async shouldRunOn(hostname: string): Promise<boolean> {
    const settings = await this.get();
    if (!settings.enabled) return false;
    if (await this.isMutedFor(hostname)) return false;
    const h = hostname.toLowerCase();
    if (settings.mode === "denylist") return !settings.denylist.includes(h);
    return settings.allowlist.includes(h);
  }
}
```

- [ ] **Step 5: Run test, expect pass**

```bash
npm test -- settingsStore
```

- [ ] **Step 6: Commit**

```bash
git add src/background/settingsStore.ts tests/unit/settingsStore.test.ts tests/test-utils/chromeMock.ts
git commit -m "Add settings store with chrome.storage mock"
```

---

### Task 9: LanguageTool client

**Files:**
- Create: `src/background/languageToolClient.ts`
- Test: `tests/unit/languageToolClient.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/unit/languageToolClient.test.ts`:
```ts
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
```

- [ ] **Step 2: Run test, expect failure**

```bash
npm test -- languageToolClient
```

- [ ] **Step 3: Implement `languageToolClient.ts`**

`src/background/languageToolClient.ts`:
```ts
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
```

- [ ] **Step 4: Run test, expect pass**

```bash
npm test -- languageToolClient
```

- [ ] **Step 5: Commit**

```bash
git add src/background/languageToolClient.ts tests/unit/languageToolClient.test.ts
git commit -m "Add LanguageTool client with rate-limit and backoff"
```

---

### Task 10: Meme client + prefetch queue

**Files:**
- Create: `src/background/memeClient.ts`
- Test: `tests/unit/memeClient.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/unit/memeClient.test.ts`:
```ts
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
```

- [ ] **Step 2: Run test, expect failure**

```bash
npm test -- memeClient
```

- [ ] **Step 3: Implement `memeClient.ts`**

`src/background/memeClient.ts`:
```ts
import { MEME_API_PRIMARY, MEME_API_FALLBACK, MEME_QUEUE_SIZE } from "../shared/constants";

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
    void this.warm(); // async refill
    return out;
  }
}
```

- [ ] **Step 4: Run test, expect pass**

```bash
npm test -- memeClient
```

- [ ] **Step 5: Commit**

```bash
git add src/background/memeClient.ts tests/unit/memeClient.test.ts
git commit -m "Add meme client with prefetch queue and fallbacks"
```

---

### Task 11: Service worker message router

**Files:**
- Create: `src/background/service_worker.ts` (replace stub)

- [ ] **Step 1: Implement `service_worker.ts`**

Note: integration test for messaging is the next task. This step is the wiring.

`src/background/service_worker.ts`:
```ts
import { LanguageToolClient } from "./languageToolClient";
import { MemeClient } from "./memeClient";
import { TokenBucket } from "./tokenBucket";
import { SettingsStore } from "./settingsStore";
import {
  LT_TOKENS_PER_MINUTE,
  LT_REFILL_MS,
  MEME_QUEUE_SIZE,
} from "../shared/constants";
import type { ToServiceWorker, ToContent } from "../shared/types";

const settings = new SettingsStore();
const bucket = new TokenBucket({ capacity: LT_TOKENS_PER_MINUTE, refillIntervalMs: LT_REFILL_MS });
const ltClient = new LanguageToolClient({ bucket });

const FALLBACK_MEMES = [
  "memes/sad-pepe.png",
  "memes/shame-bell.png",
  "memes/this-is-fine.png",
  "memes/distracted-bf.png",
  "memes/crying-jordan.png",
  "memes/you-tried.png",
].map((p) => chrome.runtime.getURL(p));

const memeClient = new MemeClient({ capacity: MEME_QUEUE_SIZE, fallbackUrls: FALLBACK_MEMES });

// Per-tab AbortController so a new check cancels the old one in that tab.
const inFlight = new Map<number, AbortController>();

chrome.runtime.onInstalled.addListener(() => { void memeClient.warm(); });
chrome.runtime.onStartup.addListener(() => { void memeClient.warm(); });

chrome.runtime.onMessage.addListener((msg: ToServiceWorker, sender, sendResponse) => {
  void handle(msg, sender).then(sendResponse);
  return true; // async
});

async function handle(msg: ToServiceWorker, sender: chrome.runtime.MessageSender): Promise<ToContent | null> {
  switch (msg.type) {
    case "CHECK_SENTENCE": {
      const tabId = sender.tab?.id ?? msg.tabId ?? -1;
      const url = sender.tab?.url ? new URL(sender.tab.url) : null;
      if (url && !(await settings.shouldRunOn(url.hostname))) {
        return { type: "VERDICT", requestId: msg.requestId, verdict: { kind: "dropped" } };
      }
      const settingsValue = await settings.get();
      inFlight.get(tabId)?.abort();
      const ctl = new AbortController();
      inFlight.set(tabId, ctl);
      const verdict = await ltClient.check({
        text: msg.sentence,
        language: settingsValue.language,
        signal: ctl.signal,
      });
      if (inFlight.get(tabId) === ctl) inFlight.delete(tabId);
      return { type: "VERDICT", requestId: msg.requestId, verdict };
    }
    case "GET_MEMES": {
      const urls = await memeClient.take(msg.count);
      return { type: "MEMES", urls };
    }
    case "GET_SETTINGS": {
      return { type: "SETTINGS", settings: await settings.get() };
    }
    case "MUTE_HOSTNAME_SESSION": {
      await settings.muteHostnameForSession(msg.hostname);
      return null;
    }
  }
}

// Notify content scripts when settings change.
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== "sync" || !changes.settings) return;
  const next = await settings.get();
  const tabs = await chrome.tabs.query({});
  for (const t of tabs) {
    if (t.id != null) {
      try {
        await chrome.tabs.sendMessage(t.id, { type: "SETTINGS_CHANGED", settings: next } satisfies ToContent);
      } catch { /* tab without content script */ }
    }
  }
});

// Panic-mute keyboard shortcut.
chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "panic-mute") return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url) return;
  await settings.muteHostnameForSession(new URL(tab.url).hostname);
});
```

- [ ] **Step 2: Run typecheck**

```bash
npm run typecheck
```
Expected: PASS.

- [ ] **Step 3: Run build**

```bash
npm run build
```
Expected: PASS — `dist/` rebuilt.

- [ ] **Step 4: Commit**

```bash
git add src/background/service_worker.ts
git commit -m "Wire service worker message router"
```

---

### Task 12: Integration test for messaging contract

**Files:**
- Create: `tests/integration/messaging.test.ts`

- [ ] **Step 1: Write the integration test**

`tests/integration/messaging.test.ts`:
```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { installChromeStorageMock } from "../test-utils/chromeMock";

// We test the handler logic directly by importing the handler function
// pattern. To keep the test focused on contract shape, we replicate
// the dispatch behavior with the real classes.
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
```

- [ ] **Step 2: Run test, expect pass**

```bash
npm test -- messaging
```

- [ ] **Step 3: Commit**

```bash
git add tests/integration/messaging.test.ts
git commit -m "Add messaging contract integration test"
```

---

## Phase 3 — Content script (Tasks 13–20)

### Task 13: Audio pool

**Files:**
- Create: `src/content/audio.ts`
- Create: `public/sounds/ding.mp3`, `public/sounds/cheer.mp3` (placeholder for now — replace before store submission)

- [ ] **Step 1: Add placeholder audio files**

```bash
mkdir -p public/sounds
# Create empty placeholders. Replace with real CC0 audio before submission.
printf "" > public/sounds/ding.mp3
printf "" > public/sounds/cheer.mp3
```

- [ ] **Step 2: Implement `audio.ts`**

`src/content/audio.ts`:
```ts
import { DING_COOLDOWN_MS } from "../shared/constants";

const audios = new Map<string, HTMLAudioElement>();
let lastPlayMs = 0;

function get(srcPath: string, volume: number): HTMLAudioElement {
  const url = chrome.runtime.getURL(srcPath);
  let a = audios.get(url);
  if (!a) {
    a = new Audio(url);
    audios.set(url, a);
  }
  a.volume = volume;
  return a;
}

export function playDing(volume: number, muted: boolean): void {
  if (muted) return;
  const now = Date.now();
  if (now - lastPlayMs < DING_COOLDOWN_MS) return;
  lastPlayMs = now;
  const ding = get("sounds/ding.mp3", Math.min(1, volume));
  const cheer = get("sounds/cheer.mp3", Math.min(1, volume * 0.7));
  for (const a of [ding, cheer]) {
    a.currentTime = 0;
    void a.play().catch(() => { /* user has not interacted yet */ });
  }
}

export function isOnCooldown(): boolean {
  return Date.now() - lastPlayMs < DING_COOLDOWN_MS;
}
```

- [ ] **Step 3: Run typecheck**

```bash
npm run typecheck
```

- [ ] **Step 4: Commit**

```bash
git add public/sounds/ src/content/audio.ts
git commit -m "Add audio pool with cooldown gate"
```

---

### Task 14: Celebration overlay (Nice ✨ + confetti)

**Files:**
- Create: `src/content/celebration.ts`

- [ ] **Step 1: Implement `celebration.ts`**

`src/content/celebration.ts`:
```ts
function attachOverlayHost(): ShadowRoot {
  const host = document.createElement("div");
  host.style.position = "fixed";
  host.style.top = "0";
  host.style.left = "0";
  host.style.zIndex = "2147483645";
  host.style.pointerEvents = "none";
  document.documentElement.appendChild(host);
  return host.attachShadow({ mode: "open" });
}

const STYLE = `
  .chip {
    position: fixed;
    transform: translate(-50%, -120%);
    padding: 4px 10px;
    background: linear-gradient(135deg, #ffe680, #ffb347);
    color: #2e2200;
    border-radius: 14px;
    font-family: system-ui, sans-serif;
    font-size: 12px;
    font-weight: 700;
    box-shadow: 0 2px 6px rgba(0,0,0,0.25);
    animation: chip-fade 600ms ease-out forwards;
  }
  @keyframes chip-fade {
    0%   { opacity: 0; transform: translate(-50%, -90%) scale(0.7); }
    25%  { opacity: 1; transform: translate(-50%, -120%) scale(1); }
    100% { opacity: 0; transform: translate(-50%, -160%) scale(1); }
  }
  .confetti {
    position: fixed;
    width: 6px; height: 8px;
    border-radius: 2px;
    animation: confetti 700ms ease-out forwards;
  }
  @keyframes confetti {
    0%   { opacity: 0; transform: translate(0,0) rotate(0); }
    20%  { opacity: 1; }
    100% { opacity: 0; transform: var(--end) rotate(360deg); }
  }
`;

const COLORS = ["#ff6b6b", "#ffd93d", "#6bcb77", "#4d96ff", "#c66bff", "#ff9f1c"];

export function celebrateAt(rect: DOMRect): void {
  const root = attachOverlayHost();
  const style = document.createElement("style");
  style.textContent = STYLE;
  root.appendChild(style);

  const x = rect.right;
  const y = rect.top;

  const chip = document.createElement("div");
  chip.className = "chip";
  chip.textContent = "Nice ✨";
  chip.style.left = `${x}px`;
  chip.style.top = `${y}px`;
  root.appendChild(chip);

  for (let i = 0; i < 6; i++) {
    const c = document.createElement("div");
    c.className = "confetti";
    const angle = -90 + (i - 2.5) * 18;
    const dist = 40 + Math.random() * 30;
    const dx = Math.cos((angle * Math.PI) / 180) * dist;
    const dy = Math.sin((angle * Math.PI) / 180) * dist;
    c.style.left = `${x}px`;
    c.style.top = `${y}px`;
    c.style.background = COLORS[i % COLORS.length]!;
    c.style.setProperty("--end", `translate(${dx}px, ${dy}px)`);
    root.appendChild(c);
  }

  setTimeout(() => (root.host as HTMLElement).remove(), 800);
}
```

- [ ] **Step 2: Commit**

```bash
git add src/content/celebration.ts
git commit -m "Add celebration overlay (Nice chip + confetti)"
```

---

### Task 15: Framework-aware sentence write

**Files:**
- Create: `src/content/frameworkWrite.ts`

- [ ] **Step 1: Implement `frameworkWrite.ts`**

`src/content/frameworkWrite.ts`:
```ts
/**
 * Replace the first occurrence of `oldSentence` in the host field with
 * `newSentence`, dispatching events that React-controlled inputs and
 * contenteditable frameworks (ProseMirror/Slate/Lexical) listen to.
 */
export function replaceSentence(field: HTMLElement, oldSentence: string, newSentence: string): boolean {
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
    const idx = field.value.indexOf(oldSentence);
    if (idx < 0) return false;
    const next = field.value.slice(0, idx) + newSentence + field.value.slice(idx + oldSentence.length);
    setNativeValue(field, next);
    field.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }
  if (field.isContentEditable) {
    return replaceInContentEditable(field, oldSentence, newSentence);
  }
  return false;
}

function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (setter) setter.call(el, value);
  else el.value = value;
}

function replaceInContentEditable(root: HTMLElement, oldSentence: string, newSentence: string): boolean {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const t = node as Text;
    const i = t.data.indexOf(oldSentence);
    if (i >= 0) {
      const before = t.data.slice(0, i);
      const after = t.data.slice(i + oldSentence.length);
      t.data = before + newSentence + after;
      const evt = new InputEvent("input", { bubbles: true, inputType: "insertReplacementText", data: newSentence });
      root.dispatchEvent(evt);
      return true;
    }
  }
  return false;
}
```

- [ ] **Step 2: Commit**

```bash
git add src/content/frameworkWrite.ts
git commit -m "Add framework-aware sentence write"
```

---

### Task 16: Toast (rate-limit / outage)

**Files:**
- Create: `src/content/toast.ts`

- [ ] **Step 1: Implement `toast.ts`**

`src/content/toast.ts`:
```ts
let toastShadow: ShadowRoot | null = null;
let activeKey: string | null = null;
let countdownTimer: number | null = null;

const STYLE = `
  .toast {
    position: fixed;
    top: 12px;
    right: 12px;
    width: 280px;
    padding: 10px 12px;
    background: #1f1f1f;
    color: #fff;
    border-radius: 8px;
    box-shadow: 0 4px 12px rgba(0,0,0,0.35);
    font-family: system-ui, sans-serif;
    font-size: 13px;
    line-height: 1.35;
    pointer-events: none;
    animation: in 200ms ease-out;
  }
  @keyframes in { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: none; } }
`;

function ensureRoot(): ShadowRoot {
  if (toastShadow) return toastShadow;
  const host = document.createElement("div");
  host.style.position = "fixed";
  host.style.top = "0";
  host.style.right = "0";
  host.style.zIndex = "2147483645";
  host.style.pointerEvents = "none";
  document.documentElement.appendChild(host);
  const root = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = STYLE;
  root.appendChild(style);
  toastShadow = root;
  return root;
}

export function showRateLimitToast(resumesInMs: number): void {
  show("rate", resumesInMs, (s) => `🚦 Spell-shame paused — LanguageTool said slow down. Resuming in 0:${String(s).padStart(2, "0")}`);
}

export function showOfflineToast(retriesInMs: number): void {
  show("offline", retriesInMs, (s) => `🚦 Spell-shame offline — retrying in 0:${String(s).padStart(2, "0")}`);
}

function show(key: string, totalMs: number, fmt: (sec: number) => string): void {
  const root = ensureRoot();
  if (activeKey === key) return; // dedupe
  if (activeKey) hide();
  activeKey = key;

  const el = document.createElement("div");
  el.className = "toast";
  root.appendChild(el);

  const start = Date.now();
  const tick = () => {
    const remainingMs = Math.max(0, totalMs - (Date.now() - start));
    el.textContent = fmt(Math.ceil(remainingMs / 1000));
    if (remainingMs <= 0) hide();
  };
  tick();
  countdownTimer = window.setInterval(tick, 250);
}

export function hide(): void {
  if (countdownTimer != null) { clearInterval(countdownTimer); countdownTimer = null; }
  if (toastShadow) {
    toastShadow.querySelectorAll(".toast").forEach((n) => n.remove());
  }
  activeKey = null;
}
```

- [ ] **Step 2: Commit**

```bash
git add src/content/toast.ts
git commit -m "Add rate-limit / offline toast"
```

---

### Task 17: Nuclear meme spray overlay

**Files:**
- Create: `src/content/overlay.ts`

- [ ] **Step 1: Implement `overlay.ts`**

`src/content/overlay.ts`:
```ts
import type { LTMatch } from "../shared/types";
import { matchesSafeWord } from "./safeWord";

const STYLE = `
  :host { all: initial; }
  .backdrop {
    position: fixed; inset: 0;
    background: rgba(0,0,0,0.55);
    z-index: 1;
  }
  .meme {
    position: fixed;
    width: var(--w, 180px);
    pointer-events: none;
    box-shadow: 4px 6px 0 rgba(0,0,0,0.5);
    border-radius: 6px;
    animation: drop 220ms ease-out backwards;
    transform: rotate(var(--rot, 0deg));
  }
  @keyframes drop {
    from { opacity: 0; transform: translateY(-30px) rotate(var(--rot, 0deg)) scale(0.9); }
    to   { opacity: 1; transform: translateY(0) rotate(var(--rot, 0deg)) scale(1); }
  }
  .card {
    position: fixed;
    top: 50%; left: 50%;
    transform: translate(-50%, -50%);
    width: min(520px, 92vw);
    background: #fff;
    color: #1c1c1c;
    border: 4px solid #d23b3b;
    border-radius: 12px;
    padding: 18px 20px;
    font-family: system-ui, sans-serif;
    box-shadow: 0 12px 40px rgba(0,0,0,0.5);
    z-index: 2;
  }
  .title { font-size: 18px; font-weight: 800; margin: 0 0 8px; text-align: center; }
  .quote { background: #f7f1f1; padding: 10px; border-radius: 6px; font-style: italic; margin-bottom: 10px; }
  .matches { margin: 0 0 12px; padding-left: 18px; font-size: 13px; }
  .label { font-size: 11px; text-transform: uppercase; color: #666; margin: 12px 0 4px; }
  .mirror {
    width: 100%;
    box-sizing: border-box;
    font: inherit;
    padding: 8px 10px;
    border: 2px solid #c97474;
    border-radius: 6px;
    outline: none;
  }
  .mirror.shake { animation: shake 200ms ease-in-out; border-color: #d23b3b; }
  @keyframes shake { 25% { transform: translateX(-4px); } 75% { transform: translateX(4px); } }
  .hint { color: #777; font-size: 11px; margin-top: 10px; text-align: center; }
`;

export interface OverlayOptions {
  sentence: string;
  matches: LTMatch[];
  memeUrls: string[];
  safeWord: string;
  onSafeWord: () => void;
  onCorrected: (corrected: string) => void;
  onMirrorTextChanged: (text: string) => void;
}

export class Overlay {
  private host: HTMLElement;
  private root: ShadowRoot;
  private mirror!: HTMLTextAreaElement;
  private dismissed = false;

  constructor(private readonly opts: OverlayOptions) {
    this.host = document.createElement("div");
    this.host.style.position = "fixed";
    this.host.style.inset = "0";
    this.host.style.zIndex = "2147483646";
    document.documentElement.appendChild(this.host);
    this.root = this.host.attachShadow({ mode: "open" });
    this.render();
  }

  private render() {
    const style = document.createElement("style");
    style.textContent = STYLE;
    this.root.appendChild(style);

    const backdrop = document.createElement("div");
    backdrop.className = "backdrop";
    this.root.appendChild(backdrop);

    for (const url of this.opts.memeUrls) {
      const img = document.createElement("img");
      img.className = "meme";
      img.src = url;
      const w = 140 + Math.floor(Math.random() * 100);
      const x = Math.floor(Math.random() * (window.innerWidth - w));
      const y = Math.floor(Math.random() * (window.innerHeight - w));
      const rot = (Math.random() - 0.5) * 24;
      img.style.left = `${x}px`;
      img.style.top = `${y}px`;
      img.style.setProperty("--w", `${w}px`);
      img.style.setProperty("--rot", `${rot}deg`);
      this.root.appendChild(img);
    }

    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <h2 class="title">😬 YOU TYPED</h2>
      <div class="quote"></div>
      <ul class="matches"></ul>
      <div class="label">Type the corrected sentence to escape</div>
      <textarea class="mirror" rows="2"></textarea>
      <div class="hint">Or type your safe word: <strong>${escapeHtml(this.opts.safeWord)}</strong></div>
    `;
    this.root.appendChild(card);

    card.querySelector(".quote")!.textContent = this.opts.sentence;
    const ul = card.querySelector(".matches")!;
    for (const m of this.opts.matches) {
      const li = document.createElement("li");
      const target = this.opts.sentence.slice(m.offset, m.offset + m.length);
      const replacement = m.replacements[0]?.value ?? "(no suggestion)";
      li.textContent = `${target} → ${replacement} (${m.message})`;
      ul.appendChild(li);
    }

    this.mirror = card.querySelector(".mirror") as HTMLTextAreaElement;
    this.mirror.addEventListener("input", () => {
      const v = this.mirror.value;
      if (matchesSafeWord(v, this.opts.safeWord)) {
        this.opts.onSafeWord();
        return;
      }
      this.opts.onMirrorTextChanged(v);
    });

    setTimeout(() => this.mirror.focus(), 0);
  }

  shake(): void {
    this.mirror.classList.remove("shake");
    void this.mirror.offsetWidth;
    this.mirror.classList.add("shake");
  }

  updateMatches(matches: LTMatch[]): void {
    const ul = this.root.querySelector(".matches")!;
    ul.innerHTML = "";
    for (const m of matches) {
      const li = document.createElement("li");
      const target = this.mirror.value.slice(m.offset, m.offset + m.length);
      const replacement = m.replacements[0]?.value ?? "(no suggestion)";
      li.textContent = `${target} → ${replacement} (${m.message})`;
      ul.appendChild(li);
    }
  }

  succeed(corrected: string): void {
    if (this.dismissed) return;
    this.dismissed = true;
    this.opts.onCorrected(corrected);
    this.dismiss();
  }

  dismiss(): void {
    this.dismissed = true;
    this.host.remove();
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}
```

- [ ] **Step 2: Commit**

```bash
git add src/content/overlay.ts
git commit -m "Add nuclear meme spray overlay with mirror field"
```

---

### Task 18: Content script main entry

**Files:**
- Replace: `src/content/main.ts` (currently a stub)

- [ ] **Step 1: Implement `content/main.ts`**

`src/content/main.ts`:
```ts
import { isEligible } from "./fieldEligibility";
import { SentenceBuffer } from "./sentenceBuffer";
import { RecentlyJudgedCache } from "./recentlyJudgedCache";
import { celebrateAt } from "./celebration";
import { playDing } from "./audio";
import { showRateLimitToast, showOfflineToast, hide as hideToast } from "./toast";
import { Overlay } from "./overlay";
import { replaceSentence } from "./frameworkWrite";
import { IDLE_DEBOUNCE_MS, MIRROR_DEBOUNCE_MS, SENTENCE_LRU_PER_FIELD, MIN_FIELD_CHARS_BEFORE_CHECK } from "../shared/constants";
import type { Settings, ToServiceWorker, ToContent, Verdict, LTMatch } from "../shared/types";

interface FieldState {
  buffer: SentenceBuffer;
  cache: RecentlyJudgedCache;
  idleTimer?: number;
}

const fields = new WeakMap<Element, FieldState>();
let settings: Settings | null = null;
let nextRequestId = 1;
const pending = new Map<number, (v: Verdict) => void>();
let activeOverlay: Overlay | null = null;

void init();

async function init(): Promise<void> {
  const initial = await sendMessage<{ type: "SETTINGS"; settings: Settings }>({ type: "GET_SETTINGS" });
  settings = initial?.settings ?? null;
  chrome.runtime.onMessage.addListener((msg: ToContent) => {
    if (msg.type === "VERDICT") pending.get(msg.requestId)?.(msg.verdict);
    if (msg.type === "SETTINGS_CHANGED") settings = msg.settings;
  });
  document.addEventListener("input", onInput, true);
  document.addEventListener("focusin", onFocusIn, true);
}

function onFocusIn(e: FocusEvent): void {
  const el = e.target as Element | null;
  if (el && isEligible(el) && !fields.has(el)) {
    fields.set(el, { buffer: new SentenceBuffer(), cache: new RecentlyJudgedCache(SENTENCE_LRU_PER_FIELD) });
  }
}

function onInput(e: Event): void {
  if (activeOverlay) return; // overlay handles its own mirror input
  const el = e.target as Element | null;
  if (!el || !isEligible(el)) return;
  let state = fields.get(el);
  if (!state) {
    state = { buffer: new SentenceBuffer(), cache: new RecentlyJudgedCache(SENTENCE_LRU_PER_FIELD) };
    fields.set(el, state);
  }
  const text = readText(el);
  if (text.length < MIN_FIELD_CHARS_BEFORE_CHECK) return;
  state.buffer.setText(text);
  if (state.idleTimer) clearTimeout(state.idleTimer);
  state.idleTimer = window.setTimeout(() => onIdle(el, state!), IDLE_DEBOUNCE_MS);
}

async function onIdle(el: Element, state: FieldState): Promise<void> {
  const finished = state.buffer.drainFinished();
  for (const sentence of finished) {
    if (state.cache.has(sentence)) continue;
    state.cache.remember(sentence);
    const verdict = await checkSentence(sentence);
    handleVerdict(el, sentence, verdict);
  }
}

async function checkSentence(sentence: string): Promise<Verdict> {
  const requestId = nextRequestId++;
  return new Promise<Verdict>((resolve) => {
    let settled = false;
    const finish = (v: Verdict) => {
      if (settled) return;
      settled = true;
      pending.delete(requestId);
      resolve(v);
    };
    pending.set(requestId, finish);
    setTimeout(() => finish({ kind: "dropped" }), 10_000);
    void chrome.runtime.sendMessage({ type: "CHECK_SENTENCE", sentence, requestId } satisfies ToServiceWorker);
  });
}

function handleVerdict(el: Element, sentence: string, verdict: Verdict): void {
  switch (verdict.kind) {
    case "clean":
      celebrateClean(el, sentence);
      hideToast();
      break;
    case "dirty":
      void showShame(el, sentence, verdict.matches);
      break;
    case "rate-limited":
      showRateLimitToast(verdict.resumesInMs);
      break;
    case "offline":
      showOfflineToast(verdict.retriesInMs);
      break;
    case "dropped":
    default:
      break;
  }
}

function celebrateClean(el: Element, sentence: string): void {
  if (!settings) return;
  const rect = endRectFor(el, sentence);
  if (rect) celebrateAt(rect);
  playDing(settings.volume, settings.muted);
}

function endRectFor(el: Element, sentence: string): DOMRect | null {
  const r = el.getBoundingClientRect();
  return r;
}

async function showShame(el: Element, sentence: string, matches: LTMatch[]): Promise<void> {
  if (activeOverlay) return; // never overlap
  const original = el as HTMLElement;
  const wasReadOnly = (original as any).readOnly ?? false;
  const wasEditable = original.getAttribute("contenteditable");

  if (original instanceof HTMLInputElement || original instanceof HTMLTextAreaElement) {
    original.readOnly = true;
  } else if (original.isContentEditable) {
    original.setAttribute("contenteditable", "false");
  }

  const memesResp = await sendMessage<{ type: "MEMES"; urls: string[] }>({ type: "GET_MEMES", count: 10 });
  let mirrorTimer: number | null = null;

  activeOverlay = new Overlay({
    sentence,
    matches,
    memeUrls: memesResp?.urls ?? [],
    safeWord: settings?.safeWord ?? "uncle",
    onSafeWord: async () => {
      const url = new URL(window.location.href);
      void chrome.runtime.sendMessage({ type: "MUTE_HOSTNAME_SESSION", hostname: url.hostname } satisfies ToServiceWorker);
      restore();
      activeOverlay?.dismiss();
      activeOverlay = null;
    },
    onCorrected: (corrected) => {
      replaceSentence(original, sentence, corrected);
      restore();
      celebrateClean(original, corrected);
      activeOverlay = null;
    },
    onMirrorTextChanged: (text) => {
      if (mirrorTimer) clearTimeout(mirrorTimer);
      mirrorTimer = window.setTimeout(async () => {
        const verdict = await checkSentence(text);
        if (!activeOverlay) return;
        if (verdict.kind === "clean") {
          activeOverlay.succeed(text);
        } else if (verdict.kind === "dirty") {
          activeOverlay.shake();
          activeOverlay.updateMatches(verdict.matches);
        }
      }, MIRROR_DEBOUNCE_MS);
    },
  });

  function restore() {
    if (original instanceof HTMLInputElement || original instanceof HTMLTextAreaElement) {
      original.readOnly = wasReadOnly;
    } else if (original.getAttribute("contenteditable") === "false") {
      if (wasEditable === null) original.removeAttribute("contenteditable");
      else original.setAttribute("contenteditable", wasEditable);
    }
  }
}

function readText(el: Element): string {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return el.value;
  if (el instanceof HTMLElement && el.isContentEditable) return el.innerText;
  return "";
}

function sendMessage<T extends ToContent>(msg: ToServiceWorker): Promise<T | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (response: T | null) => {
      if (settled) return;
      settled = true;
      resolve(response);
    };
    setTimeout(() => finish(null), 10_000);
    try {
      chrome.runtime.sendMessage(msg, (response: T) => {
        // chrome.runtime.lastError accessed to clear it; ignore the value.
        void chrome.runtime.lastError;
        finish(response ?? null);
      });
    } catch {
      finish(null);
    }
  });
}
```

- [ ] **Step 2: Run typecheck**

```bash
npm run typecheck
```

- [ ] **Step 3: Run build**

```bash
npm run build
```

- [ ] **Step 4: Commit**

```bash
git add src/content/main.ts
git commit -m "Wire content script: input watcher, verdict dispatcher, shame flow"
```

---

### Task 19: Bundled fallback memes

**Files:**
- Create: 6 placeholder PNG files in `public/memes/` (replace with curated CC0 memes before submission)

- [ ] **Step 1: Add placeholder meme images**

```bash
mkdir -p public/memes
# Create 6 placeholder transparent PNGs. Replace with curated CC0 memes
# before store submission.
for n in sad-pepe shame-bell this-is-fine distracted-bf crying-jordan you-tried; do
  printf "" > "public/memes/$n.png"
done
```

- [ ] **Step 2: Commit**

```bash
git add public/memes/
git commit -m "Add bundled fallback meme placeholders"
```

---

### Task 20: Mutation observer for late-loaded password fields

**Files:**
- Modify: `src/content/main.ts` — add a `MutationObserver` that re-evaluates eligibility when attributes change

- [ ] **Step 1: Append to `src/content/main.ts` (inside `init()`)**

Add the following inside `init()` after the `addEventListener` calls:
```ts
const obs = new MutationObserver((records) => {
  for (const r of records) {
    if (r.type === "attributes" && r.target instanceof HTMLElement) {
      // If a watched field becomes ineligible (e.g., type=password), drop it.
      if (fields.has(r.target) && !isEligible(r.target)) {
        fields.delete(r.target);
      }
    }
  }
});
obs.observe(document.documentElement, {
  attributes: true,
  subtree: true,
  attributeFilter: ["type", "autocomplete", "data-spellcheck-shame", "contenteditable"],
});
```

- [ ] **Step 2: Run typecheck**

```bash
npm run typecheck
```

- [ ] **Step 3: Commit**

```bash
git add src/content/main.ts
git commit -m "Re-evaluate field eligibility on attribute mutations"
```

---

## Phase 4 — Popup and options pages (Tasks 21–22)

### Task 21: Popup

**Files:**
- Create: `src/popup/index.html`, `src/popup/popup.ts`, `src/popup/popup.css`

- [ ] **Step 1: Write `src/popup/index.html`**

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <link rel="stylesheet" href="popup.css" />
  </head>
  <body>
    <h1>Spellcheck Shame</h1>
    <div class="row">
      <span>This site:</span>
      <button id="toggleSite" type="button">…</button>
    </div>
    <div class="row">
      <button id="muteSession" type="button">Mute for this session</button>
    </div>
    <div class="row">
      <a id="openOptions" href="#">Settings</a>
    </div>
    <script type="module" src="popup.ts"></script>
  </body>
</html>
```

- [ ] **Step 2: Write `src/popup/popup.css`**

```css
body { width: 240px; margin: 0; padding: 12px; font-family: system-ui, sans-serif; font-size: 13px; }
h1 { font-size: 14px; margin: 0 0 10px; }
.row { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
button { font: inherit; padding: 4px 8px; border: 1px solid #888; border-radius: 4px; background: #fff; cursor: pointer; }
button:hover { background: #f0f0f0; }
a { color: #2050d0; text-decoration: none; font-size: 12px; }
```

- [ ] **Step 3: Write `src/popup/popup.ts`**

```ts
import type { Settings, ToServiceWorker } from "../shared/types";

async function getActiveTab(): Promise<chrome.tabs.Tab | null> {
  const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
  return t ?? null;
}

async function getSettings(): Promise<Settings> {
  const r = await chrome.runtime.sendMessage({ type: "GET_SETTINGS" } satisfies ToServiceWorker);
  return r.settings as Settings;
}

async function paint(): Promise<void> {
  const tab = await getActiveTab();
  const settings = await getSettings();
  const hostname = tab?.url ? new URL(tab.url).hostname : "";

  const inDeny = settings.denylist.includes(hostname);
  const inAllow = settings.allowlist.includes(hostname);
  const onForSite = settings.mode === "denylist" ? !inDeny : inAllow;

  const btn = document.getElementById("toggleSite") as HTMLButtonElement;
  btn.textContent = onForSite ? "ON" : "OFF";
  btn.onclick = async () => {
    const next = { ...settings };
    if (settings.mode === "denylist") {
      next.denylist = onForSite ? [...settings.denylist, hostname] : settings.denylist.filter((h) => h !== hostname);
    } else {
      next.allowlist = onForSite ? settings.allowlist.filter((h) => h !== hostname) : [...settings.allowlist, hostname];
    }
    await chrome.storage.sync.set({ settings: next });
    await paint();
  };

  (document.getElementById("muteSession") as HTMLButtonElement).onclick = async () => {
    if (!hostname) return;
    await chrome.runtime.sendMessage({ type: "MUTE_HOSTNAME_SESSION", hostname } satisfies ToServiceWorker);
    window.close();
  };

  (document.getElementById("openOptions") as HTMLAnchorElement).onclick = (e) => {
    e.preventDefault();
    chrome.runtime.openOptionsPage();
  };
}

void paint();
```

- [ ] **Step 4: Run build**

```bash
npm run build
```

- [ ] **Step 5: Commit**

```bash
git add src/popup/
git commit -m "Add toolbar popup"
```

---

### Task 22: Options page

**Files:**
- Create: `src/options/index.html`, `src/options/options.ts`, `src/options/options.css`

- [ ] **Step 1: Write `src/options/index.html`**

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <link rel="stylesheet" href="options.css" />
  </head>
  <body>
    <h1>Spellcheck Shame — Settings</h1>

    <section>
      <label><input type="checkbox" id="enabled" /> Globally enabled</label>
    </section>

    <section>
      <label>Language
        <select id="language">
          <option value="en-US">English (US)</option>
          <option value="en-GB">English (UK)</option>
        </select>
      </label>
    </section>

    <section>
      <label>Mode
        <select id="mode">
          <option value="denylist">Run everywhere except…</option>
          <option value="allowlist">Run only on…</option>
        </select>
      </label>
      <textarea id="hosts" rows="4" placeholder="One hostname per line, e.g. twitter.com"></textarea>
    </section>

    <section>
      <label>Volume
        <input type="range" id="volume" min="0" max="1" step="0.05" />
      </label>
      <label><input type="checkbox" id="muted" /> Mute</label>
    </section>

    <section>
      <label>Safe word
        <input type="text" id="safeWord" />
      </label>
    </section>

    <button id="save" type="button">Save</button>
    <span id="status"></span>

    <script type="module" src="options.ts"></script>
  </body>
</html>
```

- [ ] **Step 2: Write `src/options/options.css`**

```css
body { font-family: system-ui, sans-serif; max-width: 600px; margin: 24px auto; padding: 0 16px; }
h1 { font-size: 18px; }
section { margin: 16px 0; }
label { display: block; margin-bottom: 4px; }
textarea, input[type="text"], select { display: block; width: 100%; box-sizing: border-box; padding: 6px; font: inherit; }
button { padding: 6px 14px; }
#status { margin-left: 10px; color: #2a8; }
```

- [ ] **Step 3: Write `src/options/options.ts`**

```ts
import { DEFAULT_SETTINGS } from "../shared/constants";
import type { Settings } from "../shared/types";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

async function load(): Promise<Settings> {
  const { settings } = await chrome.storage.sync.get("settings");
  return { ...DEFAULT_SETTINGS, ...(settings ?? {}) };
}

async function paint(): Promise<void> {
  const s = await load();
  $<HTMLInputElement>("enabled").checked = s.enabled;
  $<HTMLSelectElement>("language").value = s.language;
  $<HTMLSelectElement>("mode").value = s.mode;
  $<HTMLTextAreaElement>("hosts").value = (s.mode === "denylist" ? s.denylist : s.allowlist).join("\n");
  $<HTMLInputElement>("volume").value = String(s.volume);
  $<HTMLInputElement>("muted").checked = s.muted;
  $<HTMLInputElement>("safeWord").value = s.safeWord;
}

async function save(): Promise<void> {
  const current = await load();
  const mode = $<HTMLSelectElement>("mode").value as "denylist" | "allowlist";
  const hosts = $<HTMLTextAreaElement>("hosts").value
    .split("\n").map((h) => h.trim().toLowerCase()).filter(Boolean);
  const next: Settings = {
    enabled: $<HTMLInputElement>("enabled").checked,
    language: $<HTMLSelectElement>("language").value as "en-US" | "en-GB",
    mode,
    denylist: mode === "denylist" ? hosts : current.denylist,
    allowlist: mode === "allowlist" ? hosts : current.allowlist,
    volume: parseFloat($<HTMLInputElement>("volume").value),
    muted: $<HTMLInputElement>("muted").checked,
    safeWord: $<HTMLInputElement>("safeWord").value.trim() || "uncle",
  };
  await chrome.storage.sync.set({ settings: next });
  $("status").textContent = "Saved.";
  setTimeout(() => ($("status").textContent = ""), 1500);
}

$<HTMLSelectElement>("mode").addEventListener("change", paint);
$<HTMLButtonElement>("save").addEventListener("click", () => void save());
void paint();
```

- [ ] **Step 4: Run build**

```bash
npm run build
```

- [ ] **Step 5: Commit**

```bash
git add src/options/
git commit -m "Add options page"
```

---

## Phase 5 — End-to-end tests (Tasks 23–28)

### Task 23: Playwright config and fixtures

**Files:**
- Create: `playwright.config.ts`
- Create: `tests/e2e/fixtures/plain.html`, `tests/e2e/fixtures/contenteditable.html`, `tests/e2e/fixtures/password.html`, `tests/e2e/fixtures/codemirror.html`
- Create: `tests/e2e/_helpers.ts` — extension-load helper, MSW setup

- [ ] **Step 1: Write `playwright.config.ts`**

```ts
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 30_000,
  expect: { timeout: 5_000 },
  use: { baseURL: "http://localhost:5180" },
  webServer: {
    command: "npx http-server tests/e2e/fixtures -p 5180 --silent",
    port: 5180,
    reuseExistingServer: true,
  },
});
```

- [ ] **Step 2: Install http-server for fixtures**

```bash
npm install --save-dev http-server@^14
```

- [ ] **Step 3: Write fixtures**

`tests/e2e/fixtures/plain.html`:
```html
<!doctype html><html><body>
<textarea id="ta" style="width:80%;height:120px"></textarea>
</body></html>
```

`tests/e2e/fixtures/contenteditable.html`:
```html
<!doctype html><html><body>
<div id="ce" contenteditable="true" style="border:1px solid #888;padding:8px;min-height:100px"></div>
</body></html>
```

`tests/e2e/fixtures/password.html`:
```html
<!doctype html><html><body>
<input id="pw" type="password" />
</body></html>
```

`tests/e2e/fixtures/codemirror.html`:
```html
<!doctype html><html><body>
<div class="cm-content"><div contenteditable="true" id="cm-input" style="border:1px solid;padding:6px"></div></div>
</body></html>
```

- [ ] **Step 4: Write `tests/e2e/_helpers.ts`**

```ts
import { chromium, type BrowserContext } from "@playwright/test";
import path from "node:path";

const EXT_PATH = path.resolve("dist");

export async function launchWithExtension(): Promise<BrowserContext> {
  return await chromium.launchPersistentContext("", {
    headless: false,
    args: [
      `--disable-extensions-except=${EXT_PATH}`,
      `--load-extension=${EXT_PATH}`,
      "--no-sandbox",
    ],
  });
}

export async function getServiceWorker(ctx: BrowserContext) {
  const [sw] = ctx.serviceWorkers();
  if (sw) return sw;
  return await ctx.waitForEvent("serviceworker", { timeout: 10_000 });
}

export async function stubLT(ctx: BrowserContext, response: unknown, status = 200): Promise<void> {
  await ctx.route("https://api.languagetool.org/v2/check", (route) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(response) })
  );
}

export async function stubMemeApi(ctx: BrowserContext, urls: string[]): Promise<void> {
  let i = 0;
  await ctx.route("https://meme-api.com/gimme", (route) => {
    const url = urls[i++ % urls.length];
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ url }) });
  });
}
```

- [ ] **Step 5: Build extension before E2E run**

Add an npm script. Edit `package.json`'s scripts:
```json
"test:e2e": "npm run build && playwright test"
```

- [ ] **Step 6: Commit**

```bash
git add playwright.config.ts tests/e2e/ package.json package-lock.json
git commit -m "Add Playwright config, fixtures, and helpers"
```

---

### Task 24: Happy-path E2E

**Files:**
- Create: `tests/e2e/happy-path.spec.ts`

- [ ] **Step 1: Write the test**

`tests/e2e/happy-path.spec.ts`:
```ts
import { test, expect } from "@playwright/test";
import { launchWithExtension, stubLT, stubMemeApi } from "./_helpers";

test("clean sentence triggers Nice chip overlay", async () => {
  const ctx = await launchWithExtension();
  await stubLT(ctx, { matches: [] });
  await stubMemeApi(ctx, ["data:image/png;base64,iVBORw0KGgo="]);

  const page = await ctx.newPage();
  await page.goto("http://localhost:5180/plain.html");
  await page.fill("#ta", "Hello world today.");
  // Wait past idle debounce (800ms)
  await page.waitForTimeout(1100);

  // Confirm the celebration chip is in any shadow root.
  const chipText = await page.evaluate(() => {
    function walk(root: ShadowRoot | Document | DocumentFragment): string {
      const found = (root as any).querySelector?.(".chip") as HTMLElement | null;
      if (found) return found.textContent ?? "";
      const all = (root as any).querySelectorAll?.("*") ?? [];
      for (const el of Array.from(all) as HTMLElement[]) {
        if ((el as any).shadowRoot) {
          const inner = walk((el as any).shadowRoot);
          if (inner) return inner;
        }
      }
      return "";
    }
    return walk(document);
  });
  expect(chipText).toContain("Nice");

  await ctx.close();
});
```

- [ ] **Step 2: Run E2E**

```bash
npm run test:e2e -- happy-path
```
Expected: PASS. All shadow roots in this extension use `mode: "open"`, so the test traverses them via the standard `(el as any).shadowRoot` property.

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/happy-path.spec.ts
git commit -m "Add happy-path E2E test"
```

---

### Task 25: Mistake-path E2E

**Files:**
- Create: `tests/e2e/mistake-path.spec.ts`

- [ ] **Step 1: Write the test**

`tests/e2e/mistake-path.spec.ts`:
```ts
import { test, expect } from "@playwright/test";
import { launchWithExtension, stubLT, stubMemeApi } from "./_helpers";

test("dirty sentence shows meme spray; retyping clean dismisses it", async () => {
  const ctx = await launchWithExtension();

  let call = 0;
  await ctx.route("https://api.languagetool.org/v2/check", async (route, req) => {
    call++;
    const text = (await req.postData()) ?? "";
    const isDirty = text.includes("recieved");
    const body = isDirty
      ? { matches: [{ message: "Misspelling", offset: 2, length: 8, replacements: [{ value: "received" }], rule: { id: "MORFOLOGIK" } }] }
      : { matches: [] };
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
  await stubMemeApi(ctx, ["data:image/png;base64,iVBORw0KGgo="]);

  const page = await ctx.newPage();
  await page.goto("http://localhost:5180/plain.html");
  await page.fill("#ta", "I recieved my package.");
  await page.waitForTimeout(1100);

  // Overlay card should appear.
  const cardVisible = await page.evaluate(() => {
    const all = document.documentElement.querySelectorAll("*");
    for (const el of Array.from(all) as HTMLElement[]) {
      const r = (el as any).shadowRoot;
      if (r && r.querySelector(".card")) return true;
    }
    return false;
  });
  expect(cardVisible).toBe(true);

  // Type the corrected sentence into the mirror.
  await page.evaluate(() => {
    const all = document.documentElement.querySelectorAll("*");
    for (const el of Array.from(all) as HTMLElement[]) {
      const r = (el as any).shadowRoot;
      const m = r?.querySelector(".mirror") as HTMLTextAreaElement | null;
      if (m) {
        m.value = "I received my package.";
        m.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
  });
  await page.waitForTimeout(700);

  // Original textarea should now contain the corrected text.
  const corrected = await page.locator("#ta").inputValue();
  expect(corrected).toContain("received");

  await ctx.close();
});
```

- [ ] **Step 2: Run E2E**

```bash
npm run test:e2e -- mistake-path
```

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/mistake-path.spec.ts
git commit -m "Add mistake-path E2E test"
```

---

### Task 26: Kill-switch E2E

**Files:**
- Create: `tests/e2e/kill-switch.spec.ts`

- [ ] **Step 1: Write the test**

`tests/e2e/kill-switch.spec.ts`:
```ts
import { test, expect } from "@playwright/test";
import { launchWithExtension, stubLT, stubMemeApi } from "./_helpers";

test("typing safe word in mirror dismisses overlay and silences site for session", async () => {
  const ctx = await launchWithExtension();
  await ctx.route("https://api.languagetool.org/v2/check", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ matches: [{ message: "x", offset: 0, length: 4, replacements: [{ value: "Hi" }], rule: { id: "X" } }] }) })
  );
  await stubMemeApi(ctx, ["data:image/png;base64,iVBORw0KGgo="]);

  const page = await ctx.newPage();
  await page.goto("http://localhost:5180/plain.html");
  await page.fill("#ta", "Helo world today.");
  await page.waitForTimeout(1100);

  // Type safe word "uncle" into mirror.
  await page.evaluate(() => {
    const all = document.documentElement.querySelectorAll("*");
    for (const el of Array.from(all) as HTMLElement[]) {
      const r = (el as any).shadowRoot;
      const m = r?.querySelector(".mirror") as HTMLTextAreaElement | null;
      if (m) {
        m.value = "uncle";
        m.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
  });
  await page.waitForTimeout(300);

  // Overlay gone.
  const overlayPresent = await page.evaluate(() => {
    const all = document.documentElement.querySelectorAll("*");
    for (const el of Array.from(all) as HTMLElement[]) {
      const r = (el as any).shadowRoot;
      if (r && r.querySelector(".card")) return true;
    }
    return false;
  });
  expect(overlayPresent).toBe(false);

  // Type another dirty sentence — should NOT trigger another spray.
  await page.fill("#ta", "Helo world today. Anothr typo here.");
  await page.waitForTimeout(1100);
  const stillSilent = await page.evaluate(() => {
    const all = document.documentElement.querySelectorAll("*");
    for (const el of Array.from(all) as HTMLElement[]) {
      const r = (el as any).shadowRoot;
      if (r && r.querySelector(".card")) return false;
    }
    return true;
  });
  expect(stillSilent).toBe(true);

  await ctx.close();
});
```

- [ ] **Step 2: Run E2E**

```bash
npm run test:e2e -- kill-switch
```

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/kill-switch.spec.ts
git commit -m "Add kill-switch E2E test"
```

---

### Task 27: Rate-limit toast E2E

**Files:**
- Create: `tests/e2e/rate-limit.spec.ts`

- [ ] **Step 1: Write the test**

`tests/e2e/rate-limit.spec.ts`:
```ts
import { test, expect } from "@playwright/test";
import { launchWithExtension } from "./_helpers";

test("LanguageTool 429 surfaces an offline toast", async () => {
  const ctx = await launchWithExtension();
  await ctx.route("https://api.languagetool.org/v2/check", (route) =>
    route.fulfill({ status: 429, contentType: "text/plain", body: "" })
  );

  const page = await ctx.newPage();
  await page.goto("http://localhost:5180/plain.html");
  await page.fill("#ta", "Some sentence here.");
  await page.waitForTimeout(1100);

  const toastText = await page.evaluate(() => {
    const all = document.documentElement.querySelectorAll("*");
    for (const el of Array.from(all) as HTMLElement[]) {
      const r = (el as any).shadowRoot;
      const t = r?.querySelector(".toast") as HTMLElement | null;
      if (t) return t.textContent ?? "";
    }
    return "";
  });
  expect(toastText.toLowerCase()).toContain("offline");

  await ctx.close();
});
```

- [ ] **Step 2: Run E2E**

```bash
npm run test:e2e -- rate-limit
```

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/rate-limit.spec.ts
git commit -m "Add rate-limit toast E2E test"
```

---

### Task 28: Field-skip E2E

**Files:**
- Create: `tests/e2e/field-skip.spec.ts`

- [ ] **Step 1: Write the test**

`tests/e2e/field-skip.spec.ts`:
```ts
import { test, expect } from "@playwright/test";
import { launchWithExtension, stubLT, stubMemeApi } from "./_helpers";

test("password input does not trigger any check", async () => {
  const ctx = await launchWithExtension();

  const ltCalls: number[] = [];
  await ctx.route("https://api.languagetool.org/v2/check", async (route) => {
    ltCalls.push(Date.now());
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ matches: [] }) });
  });
  await stubMemeApi(ctx, ["data:image/png;base64,iVBORw0KGgo="]);

  const page = await ctx.newPage();
  await page.goto("http://localhost:5180/password.html");
  await page.fill("#pw", "MyPassword123!");
  await page.waitForTimeout(1500);

  expect(ltCalls.length).toBe(0);

  await ctx.close();
});
```

- [ ] **Step 2: Run E2E**

```bash
npm run test:e2e -- field-skip
```

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/field-skip.spec.ts
git commit -m "Add field-skip E2E test"
```

---

## Phase 6 — Store readiness (Tasks 29–31)

### Task 29: Privacy policy

**Files:**
- Create: `PRIVACY.md`

- [ ] **Step 1: Write `PRIVACY.md`**

```markdown
# Spellcheck Shame — Privacy Policy

Last updated: 2026-05-07.

## What we collect from your device

When the extension is enabled on a site, completed sentences from text fields
you type into are read into memory in the extension's content script. A
"completed sentence" is text terminated by `.`, `!`, `?`, or a hard newline.

## What we send and where

- **Sentence text** is sent to `https://api.languagetool.org/v2/check` for
  spelling and grammar analysis. Use of the LanguageTool API is governed
  by [LanguageTool's privacy policy](https://languagetool.org/legal/privacy).
- **Meme requests** are made to `https://meme-api.com/gimme` and
  (as fallback) `https://api.imgflip.com/get_memes`. These requests do
  not contain any user-typed data.

## What we store on your device

Only your settings: language, volume, mute state, per-site enable/disable
list, and your safe word. We never store the text you type.

## What we store on our servers

Nothing. The extension has no backend. We operate no server.

## What we share with third parties

Only the data described above, only with the services listed.

## How to opt out

- Disable the extension globally from the toolbar popup or `chrome://extensions`.
- Disable for a specific site from the toolbar popup.
- Press `Ctrl+Shift+U` (or `Cmd+Shift+U` on macOS) to mute the active
  site for the rest of the browser session.
- Type your configured safe word in the meme-spray mirror field to
  immediately mute the active site for the session.

## Sensitive fields we never read

- Password fields (`<input type="password">`)
- Email, URL, number, telephone, search, and hidden inputs
- Inputs with `autocomplete` containing `password`, `cc-`, or `one-time-code`
- Fields whose `aria-label` matches passwords, OTP, 2FA, CVV, or card numbers
- Code editor surfaces (CodeMirror, Monaco, Ace)
- Any element with `data-spellcheck-shame="off"`

## Contact

Questions? Open an issue at <https://github.com/EXAMPLE/spellcheck-shame> or
email markwbaker14@gmail.com.
```

Replace `EXAMPLE` with the actual GitHub repo path before publishing.

- [ ] **Step 2: Commit**

```bash
git add PRIVACY.md
git commit -m "Add privacy policy"
```

---

### Task 30: README and icon stubs

**Files:**
- Create: `README.md`, `public/icons/icon-16.png`, `public/icons/icon-48.png`, `public/icons/icon-128.png` (placeholder PNGs — replace before submission)

- [ ] **Step 1: Write `README.md`**

```markdown
# Spellcheck Shame

A Chrome extension that watches what you type. Clean sentences get a
DING + tiny celebration. Typos and grammar mistakes summon a full-screen
meme spray that locks the field until you fix the sentence (or type your
safe word).

## Development

```bash
npm install
npm run dev          # Vite dev server with hot reload of the extension
npm test             # Unit + integration
npm run test:e2e     # End-to-end (loads extension in real Chromium)
npm run build        # Production build to dist/
```

Load `dist/` in `chrome://extensions` (Developer mode → Load unpacked).

## Architecture

See [docs/superpowers/specs/2026-05-07-spellcheck-extension-design.md](docs/superpowers/specs/2026-05-07-spellcheck-extension-design.md).

## Privacy

See [PRIVACY.md](PRIVACY.md).
```

- [ ] **Step 2: Add placeholder icons**

```bash
mkdir -p public/icons
for size in 16 48 128; do
  printf "" > "public/icons/icon-$size.png"
done
```

(Replace with real icons before store submission. Recommend a 128×128 base PNG and let Chrome scale, but providing all three is safer.)

- [ ] **Step 3: Commit**

```bash
git add README.md public/icons/
git commit -m "Add README and icon placeholders"
```

---

### Task 31: Build, manual smoke, and tag

**Files:** none new

- [ ] **Step 1: Full type check, unit + integration, build**

```bash
npm run lint
npm run typecheck
npm test
npm run build
```
Expected: all PASS, `dist/` populated.

- [ ] **Step 2: Manual smoke test in real Chrome**

Load `dist/` in `chrome://extensions` (Developer mode → Load unpacked).

Walk through this checklist on the listed sites. Document failures as new tasks.

- [ ] Plain HTML textarea (use `tests/e2e/fixtures/plain.html` opened locally)
- [ ] Twitter/X compose box
- [ ] Gmail compose body
- [ ] GitHub PR description
- [ ] Reddit comment box
- [ ] Google Docs (verify we cleanly skip — canvas-rendered, no overlay should ever appear)
- [ ] Notion page
- [ ] Verify password field on a real login page never triggers a spray

For each: type a clean sentence ending in `.` and verify a DING fires; type a misspelled sentence and verify the meme spray appears, retype it clean, verify the sentence in the original field is updated.

- [ ] **Step 3: Run E2E suite**

```bash
npm run test:e2e
```
Expected: all 5 specs PASS.

- [ ] **Step 4: Tag v0.1.0**

```bash
git tag -a v0.1.0 -m "v0.1.0 — initial Chrome Web Store candidate"
```

- [ ] **Step 5: Commit any final docs**

```bash
git add -A && git diff --cached --quiet || git commit -m "Final smoke-test cleanup"
```

---

## Definition of done

- All unit, integration, and E2E tests pass locally.
- Manual smoke checklist (Task 31, Step 2) passes on at least 3 of the listed sites with the rest documented as known issues.
- `npm run build` produces a `dist/` folder loadable as an unpacked extension.
- `PRIVACY.md` and `README.md` exist; privacy policy URL ready to host.
- Real (non-placeholder) audio, memes, and icons committed before store submission. (These are intentionally placeholders in this plan; the open questions in the spec call them out.)

## Out-of-scope follow-ups

- Localization beyond `en-US` / `en-GB`
- Self-hosted LanguageTool option
- Statistics / streaks UI
- Per-meme content moderation
- Mobile (Chrome Android does not support extensions)

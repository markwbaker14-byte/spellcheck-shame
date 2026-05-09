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
let activeOverlay: Overlay | null = null;

// crxjs v2 wraps content scripts and calls `onExecute` from the loader,
// so a bare top-level call would never fire. Export it instead.
export function onExecute(): void {
  console.log("[spellcheck-shame] content script loaded");
  void init();
}

async function init(): Promise<void> {
  const initial = await sendMessage<{ type: "SETTINGS"; settings: Settings }>({ type: "GET_SETTINGS" });
  settings = initial?.settings ?? null;
  chrome.runtime.onMessage.addListener((msg: ToContent) => {
    if (msg.type === "SETTINGS_CHANGED") settings = msg.settings;
  });
  document.addEventListener("input", onInput, true);
  document.addEventListener("focusin", onFocusIn, true);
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
  if (!el || !isEligible(el)) { console.log("[ss] input ignored: not eligible", el); return; }
  let state = fields.get(el);
  if (!state) {
    state = { buffer: new SentenceBuffer(), cache: new RecentlyJudgedCache(SENTENCE_LRU_PER_FIELD) };
    fields.set(el, state);
  }
  const text = readText(el);
  if (text.length < MIN_FIELD_CHARS_BEFORE_CHECK) { console.log("[ss] input under threshold:", text.length); return; }
  console.log("[ss] input scheduled, len=", text.length);
  state.buffer.setText(text);
  if (state.idleTimer) clearTimeout(state.idleTimer);
  state.idleTimer = window.setTimeout(() => onIdle(el, state!), IDLE_DEBOUNCE_MS);
}

async function onIdle(el: Element, state: FieldState): Promise<void> {
  const finished = state.buffer.drainFinished();
  console.log("[ss] idle fired, finished sentences=", finished);
  for (const sentence of finished) {
    if (state.cache.has(sentence)) continue;
    state.cache.remember(sentence);
    const verdict = await checkSentence(sentence);
    console.log("[ss] verdict for", JSON.stringify(sentence), "=", verdict);
    handleVerdict(el, sentence, verdict);
  }
}

async function checkSentence(sentence: string): Promise<Verdict> {
  const requestId = nextRequestId++;
  const msg: ToServiceWorker = { type: "CHECK_SENTENCE", sentence, requestId };
  return new Promise<Verdict>((resolve) => {
    let settled = false;
    const finish = (v: Verdict) => {
      if (settled) return;
      settled = true;
      resolve(v);
    };
    setTimeout(() => finish({ kind: "dropped" }), 10_000);
    try {
      chrome.runtime.sendMessage(msg, (response: { type: "VERDICT"; verdict: Verdict } | undefined) => {
        void chrome.runtime.lastError;
        if (response && response.type === "VERDICT") finish(response.verdict);
        else finish({ kind: "dropped" });
      });
    } catch {
      finish({ kind: "dropped" });
    }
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
  console.log("[ss] celebrateClean settings=", settings);
  const rect = endRectFor(el, sentence);
  if (rect) celebrateAt(rect);
  playDing(settings?.volume ?? 0.7, settings?.muted ?? false);
}

function endRectFor(el: Element, _sentence: string): DOMRect | null {
  const r = el.getBoundingClientRect();
  // Anchor near the field's bottom-right so the chip floats up over the
  // field (visible) rather than above its top edge (often off-screen for
  // fields near the viewport top).
  return DOMRect.fromRect({ x: r.right - 8, y: r.bottom - 8, width: 0, height: 0 });
}

async function showShame(el: Element, sentence: string, matches: LTMatch[]): Promise<void> {
  if (activeOverlay) return; // never overlap
  const original = el as HTMLElement;
  const wasReadOnly = (original as HTMLInputElement).readOnly ?? false;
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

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

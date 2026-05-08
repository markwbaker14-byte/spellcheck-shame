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

export const LT_DISABLED_RULES = [
  "WORDINESS",
  "REDUNDANCY",
  "STYLE",
  "PASSIVE_VOICE_SIMPLE",
  "EN_QUOTES",
];

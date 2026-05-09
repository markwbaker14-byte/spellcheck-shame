export interface LTMatch {
  message: string;
  shortMessage?: string;
  offset: number;
  length: number;
  replacements: { value: string }[];
  rule: { id: string; category?: { id: string; name?: string } };
}

export type Verdict =
  | { kind: "clean"; sentence: string }
  | { kind: "dirty"; sentence: string; matches: LTMatch[] }
  | { kind: "rate-limited"; resumesInMs: number }
  | { kind: "offline"; retriesInMs: number }
  | { kind: "dropped" };

export type ListMode = "denylist" | "allowlist";

export interface Settings {
  enabled: boolean;
  mode: ListMode;
  denylist: string[];
  allowlist: string[];
  language: "en-US" | "en-GB";
  volume: number;
  muted: boolean;
  safeWord: string;
}

export type ToServiceWorker =
  | { type: "CHECK_SENTENCE"; sentence: string; tabId?: number; requestId: number }
  | { type: "GET_MEMES"; count: number }
  | { type: "GET_SETTINGS" }
  | { type: "MUTE_HOSTNAME_SESSION"; hostname: string };

export type ToContent =
  | { type: "VERDICT"; requestId: number; verdict: Verdict }
  | { type: "MEMES"; urls: string[] }
  | { type: "SETTINGS"; settings: Settings }
  | { type: "SETTINGS_CHANGED"; settings: Settings };

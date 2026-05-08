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

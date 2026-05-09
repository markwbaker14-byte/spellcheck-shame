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

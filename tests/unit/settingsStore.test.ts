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
    expect(result.enabled).toBe(true);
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

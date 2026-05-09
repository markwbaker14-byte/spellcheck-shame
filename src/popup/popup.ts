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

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

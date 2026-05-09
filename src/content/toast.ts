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

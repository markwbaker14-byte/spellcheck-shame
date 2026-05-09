function attachOverlayHost(): ShadowRoot {
  const host = document.createElement("div");
  host.style.position = "fixed";
  host.style.top = "0";
  host.style.left = "0";
  host.style.zIndex = "2147483645";
  host.style.pointerEvents = "none";
  document.documentElement.appendChild(host);
  return host.attachShadow({ mode: "open" });
}

const STYLE = `
  .chip {
    position: fixed;
    transform: translate(-50%, -120%);
    padding: 4px 10px;
    background: linear-gradient(135deg, #ffe680, #ffb347);
    color: #2e2200;
    border-radius: 14px;
    font-family: system-ui, sans-serif;
    font-size: 12px;
    font-weight: 700;
    box-shadow: 0 2px 6px rgba(0,0,0,0.25);
    animation: chip-fade 600ms ease-out forwards;
  }
  @keyframes chip-fade {
    0%   { opacity: 0; transform: translate(-50%, -90%) scale(0.7); }
    25%  { opacity: 1; transform: translate(-50%, -120%) scale(1); }
    100% { opacity: 0; transform: translate(-50%, -160%) scale(1); }
  }
  .confetti {
    position: fixed;
    width: 6px; height: 8px;
    border-radius: 2px;
    animation: confetti 700ms ease-out forwards;
  }
  @keyframes confetti {
    0%   { opacity: 0; transform: translate(0,0) rotate(0); }
    20%  { opacity: 1; }
    100% { opacity: 0; transform: var(--end) rotate(360deg); }
  }
`;

const COLORS = ["#ff6b6b", "#ffd93d", "#6bcb77", "#4d96ff", "#c66bff", "#ff9f1c"];

export function celebrateAt(rect: DOMRect): void {
  const root = attachOverlayHost();
  const style = document.createElement("style");
  style.textContent = STYLE;
  root.appendChild(style);

  const x = rect.right;
  const y = rect.top;

  const chip = document.createElement("div");
  chip.className = "chip";
  chip.textContent = "Nice ✨";
  chip.style.left = `${x}px`;
  chip.style.top = `${y}px`;
  root.appendChild(chip);

  for (let i = 0; i < 6; i++) {
    const c = document.createElement("div");
    c.className = "confetti";
    const angle = -90 + (i - 2.5) * 18;
    const dist = 40 + Math.random() * 30;
    const dx = Math.cos((angle * Math.PI) / 180) * dist;
    const dy = Math.sin((angle * Math.PI) / 180) * dist;
    c.style.left = `${x}px`;
    c.style.top = `${y}px`;
    c.style.background = COLORS[i % COLORS.length]!;
    c.style.setProperty("--end", `translate(${dx}px, ${dy}px)`);
    root.appendChild(c);
  }

  setTimeout(() => (root.host as HTMLElement).remove(), 800);
}

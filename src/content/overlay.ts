import type { LTMatch } from "../shared/types";
import { matchesSafeWord } from "./safeWord";

const STYLE = `
  :host { all: initial; }
  .backdrop {
    position: fixed; inset: 0;
    background: rgba(0,0,0,0.55);
    z-index: 1;
  }
  .meme {
    position: fixed;
    width: var(--w, 180px);
    pointer-events: none;
    box-shadow: 4px 6px 0 rgba(0,0,0,0.5);
    border-radius: 6px;
    animation: drop 220ms ease-out backwards;
    transform: rotate(var(--rot, 0deg));
  }
  @keyframes drop {
    from { opacity: 0; transform: translateY(-30px) rotate(var(--rot, 0deg)) scale(0.9); }
    to   { opacity: 1; transform: translateY(0) rotate(var(--rot, 0deg)) scale(1); }
  }
  .card {
    position: fixed;
    top: 50%; left: 50%;
    transform: translate(-50%, -50%);
    width: min(520px, 92vw);
    background: #fff;
    color: #1c1c1c;
    border: 4px solid #d23b3b;
    border-radius: 12px;
    padding: 18px 20px;
    font-family: system-ui, sans-serif;
    box-shadow: 0 12px 40px rgba(0,0,0,0.5);
    z-index: 2;
  }
  .title { font-size: 18px; font-weight: 800; margin: 0 0 8px; text-align: center; }
  .quote { background: #f7f1f1; padding: 10px; border-radius: 6px; font-style: italic; margin-bottom: 10px; }
  .matches { margin: 0 0 12px; padding-left: 18px; font-size: 13px; }
  .label { font-size: 11px; text-transform: uppercase; color: #666; margin: 12px 0 4px; }
  .mirror {
    width: 100%;
    box-sizing: border-box;
    font: inherit;
    padding: 8px 10px;
    border: 2px solid #c97474;
    border-radius: 6px;
    outline: none;
  }
  .mirror.shake { animation: shake 200ms ease-in-out; border-color: #d23b3b; }
  @keyframes shake { 25% { transform: translateX(-4px); } 75% { transform: translateX(4px); } }
  .hint { color: #777; font-size: 11px; margin-top: 10px; text-align: center; }
`;

export interface OverlayOptions {
  sentence: string;
  matches: LTMatch[];
  memeUrls: string[];
  safeWord: string;
  onSafeWord: () => void;
  onCorrected: (corrected: string) => void;
  onMirrorTextChanged: (text: string) => void;
}

export class Overlay {
  private host: HTMLElement;
  private root: ShadowRoot;
  private mirror!: HTMLTextAreaElement;
  private dismissed = false;

  constructor(private readonly opts: OverlayOptions) {
    this.host = document.createElement("div");
    this.host.style.position = "fixed";
    this.host.style.inset = "0";
    this.host.style.zIndex = "2147483646";
    document.documentElement.appendChild(this.host);
    this.root = this.host.attachShadow({ mode: "open" });
    this.render();
  }

  private render() {
    const style = document.createElement("style");
    style.textContent = STYLE;
    this.root.appendChild(style);

    const backdrop = document.createElement("div");
    backdrop.className = "backdrop";
    this.root.appendChild(backdrop);

    for (const url of this.opts.memeUrls) {
      const img = document.createElement("img");
      img.className = "meme";
      img.src = url;
      const w = 140 + Math.floor(Math.random() * 100);
      const x = Math.floor(Math.random() * (window.innerWidth - w));
      const y = Math.floor(Math.random() * (window.innerHeight - w));
      const rot = (Math.random() - 0.5) * 24;
      img.style.left = `${x}px`;
      img.style.top = `${y}px`;
      img.style.setProperty("--w", `${w}px`);
      img.style.setProperty("--rot", `${rot}deg`);
      this.root.appendChild(img);
    }

    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <h2 class="title">😬 YOU TYPED</h2>
      <div class="quote"></div>
      <ul class="matches"></ul>
      <div class="label">Type the corrected sentence to escape</div>
      <textarea class="mirror" rows="2"></textarea>
      <div class="hint">Or type your safe word: <strong>${escapeHtml(this.opts.safeWord)}</strong></div>
    `;
    this.root.appendChild(card);

    card.querySelector(".quote")!.textContent = this.opts.sentence;
    const ul = card.querySelector(".matches")!;
    for (const m of this.opts.matches) {
      const li = document.createElement("li");
      const target = this.opts.sentence.slice(m.offset, m.offset + m.length);
      const replacement = m.replacements[0]?.value ?? "(no suggestion)";
      li.textContent = `${target} → ${replacement} (${m.message})`;
      ul.appendChild(li);
    }

    this.mirror = card.querySelector(".mirror") as HTMLTextAreaElement;
    this.mirror.addEventListener("input", () => {
      const v = this.mirror.value;
      if (matchesSafeWord(v, this.opts.safeWord)) {
        this.opts.onSafeWord();
        return;
      }
      this.opts.onMirrorTextChanged(v);
    });

    setTimeout(() => this.mirror.focus(), 0);
  }

  shake(): void {
    this.mirror.classList.remove("shake");
    void this.mirror.offsetWidth;
    this.mirror.classList.add("shake");
  }

  updateMatches(matches: LTMatch[]): void {
    const ul = this.root.querySelector(".matches")!;
    ul.innerHTML = "";
    for (const m of matches) {
      const li = document.createElement("li");
      const target = this.mirror.value.slice(m.offset, m.offset + m.length);
      const replacement = m.replacements[0]?.value ?? "(no suggestion)";
      li.textContent = `${target} → ${replacement} (${m.message})`;
      ul.appendChild(li);
    }
  }

  succeed(corrected: string): void {
    if (this.dismissed) return;
    this.dismissed = true;
    this.opts.onCorrected(corrected);
    this.dismiss();
  }

  dismiss(): void {
    this.dismissed = true;
    this.host.remove();
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

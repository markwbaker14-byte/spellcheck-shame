# Spellcheck Shame

A Chrome extension that watches what you type. Clean sentences get a
DING + tiny celebration. Typos and grammar mistakes summon a full-screen
meme spray that locks the field until you fix the sentence (or type your
safe word).

## Development

```bash
npm install
npm run dev          # Vite dev server with hot reload of the extension
npm test             # Unit + integration
npm run test:e2e     # End-to-end (loads extension in real Chromium)
npm run build        # Production build to dist/
```

Load `dist/` in `chrome://extensions` (Developer mode → Load unpacked).

## Architecture

See [docs/superpowers/specs/2026-05-07-spellcheck-extension-design.md](docs/superpowers/specs/2026-05-07-spellcheck-extension-design.md).

## Privacy

See [PRIVACY.md](PRIVACY.md).

# Spellcheck Shame Extension — Design

**Date:** 2026-05-07
**Status:** Approved through brainstorming, ready for implementation plan

## Goal

A Chrome extension that watches text input on every site. Each completed sentence is checked for spelling and grammar. A clean sentence is rewarded with a "DING + cheer" audio cue and a small celebration animation at the cursor. A dirty sentence triggers a full-screen meme spray that locks the field and forces the user to retype the sentence cleanly before they can continue.

## Scope and goals

**In scope (v1):**
- Manifest V3 Chrome extension targeting the Chrome Web Store
- Watches `<input type="text">`, `<textarea>`, and `contenteditable="true"` elements on any HTTP/HTTPS site
- Pause-based detection (~800ms idle) for finished sentences
- LanguageTool free-tier API for spelling + basic grammar checking
- English only (`en-US`, with `en-GB` selectable in settings)
- Live meme fetching from `meme-api.com` with prefetch queue + bundled fallback set
- Bundled "DING + cheer" audio
- Per-site enable/disable, session kill switch, configurable safe word
- Privacy policy hosted at a public URL for store review

**Out of scope (v1):**
- Other languages
- Self-hosted LanguageTool
- Sync across browsers beyond Chrome's native `storage.sync`
- Mobile (Chrome on Android does not support extensions)
- Auto-correct without user retype
- Style suggestions (only spelling + basic grammar)

## User decisions captured during brainstorming

| # | Decision | Choice |
|---|---|---|
| 1 | Where it runs | Browser extension watching every text field on every site |
| 2 | What counts as a mistake | Spelling + basic grammar (LanguageTool API) |
| 3 | When checks fire | Pause-based (~800ms idle, after sentence terminator or hard newline) |
| 4 | Disruption level | Nuclear: full-screen meme takeover until fixed |
| 5 | Unblock mechanism | Manual retype (must type sentence clean) + safe-word kill switch |
| 6 | Meme source | Live API with prefetch cache (and small bundled fallback) |
| 7 | Celebration | Audio + small "Nice ✨" chip + 6-particle confetti puff at cursor (~600ms) |
| 8 | Distribution | Chrome Web Store target |

## Architecture

```
┌──────────────────────────── Browser tab ─────────────────────────────┐
│                                                                       │
│   [ webpage with text inputs ]                                        │
│                                                                       │
│   ┌──────────────── Content script ──────────────────────┐            │
│   │  • Listens for input events on eligible fields       │            │
│   │  • Buffers text per-field, detects sentence endings  │            │
│   │  • Renders meme-spray overlay (Shadow DOM)           │            │
│   │  • Plays DING audio via HTMLAudioElement             │            │
│   │  • Sends "check sentence" / "fetch memes" messages   │            │
│   └────────────────────────┬─────────────────────────────┘            │
└────────────────────────────┼──────────────────────────────────────────┘
                             │ chrome.runtime.sendMessage
                             ▼
┌──────────────── Service worker (background) ──────────────────────────┐
│  • LanguageTool API client (rate-limited, AbortController per tab)    │
│  • Meme API client (prefetch queue size 12, bundled fallback)         │
│  • Settings store (per-site enable, language, etc.) in chrome.storage │
│  • Token-bucket rate limiter, exponential backoff on errors           │
└────────────────────────────────────────────────────────────────────────┘

┌──────── Toolbar popup ────────┐    ┌──────── Options page ──────────┐
│  • Per-site on/off toggle      │    │  • Language picker (en-US/GB)  │
│  • Mute-this-site button       │    │  • Default volume / mute       │
│  • Status: enabled/muted/all   │    │  • Manage allowlist/denylist   │
└────────────────────────────────┘    │  • Safe word configuration     │
                                      └────────────────────────────────┘
```

### Architecture choice rationale

Considered three options:

- **A — All-in-one content script.** Rejected: page CSPs on strict sites (Twitter, GitHub, banks) block extension `fetch` calls; per-tab meme caches are wasteful; rate limits become hard to track across tabs.
- **B — Content script + background service worker (selected).** Canonical Manifest V3 split. Service worker bypasses page CSP for API calls, holds shared meme cache, tracks rate limits in one place.
- **C — B plus an Offscreen Document for audio.** Rejected for v1: content script audio is fine while the user is typing (focus is on the field). Can upgrade to C later if observed reliability issues warrant it.

### Components

- `manifest.json` — MV3, host_permissions `<all_urls>`, storage, action, options_page, commands
- `content/main.ts` — input watcher, sentence buffer, message dispatcher
- `content/overlay.ts` — Shadow DOM meme-spray overlay
- `content/celebration.ts` — Shadow DOM celebration chip + confetti
- `content/audio.ts` — HTMLAudioElement pool, mute gating
- `content/fieldEligibility.ts` — eligibility rules, mutation observer for late-loaded password fields
- `background/service_worker.ts` — message router, settings, rate limiter, meme prefetcher
- `background/languageToolClient.ts` — LT API wrapper with AbortController + backoff
- `background/memeClient.ts` — meme API wrapper with prefetch queue
- `popup/index.html|.ts` — toolbar popup
- `options/index.html|.ts` — settings page
- `assets/sounds/ding.mp3`, `cheer.mp3` — bundled audio (CC0 from freesound.org)
- `assets/icons/` — toolbar icons (enabled / disabled / fired states)
- `assets/memes/` — small fallback set (~6 memes) for when meme API is down

### Stack

- TypeScript + Vite + `@crxjs/vite-plugin` for hot-reload extension dev
- Vitest for unit + integration tests
- Playwright for E2E tests against Chromium with the extension loaded
- MSW (Mock Service Worker) to intercept LT and meme API calls in E2E

## Sentence pipeline

```
keystroke ──► input event ──► buffer.append(char)
                                    │
                       ┌────────────┴────────────┐
                       │  resetIdleTimer(800ms)  │
                       └────────────┬────────────┘
                                    │ (timer fires)
                                    ▼
                  ┌─────────────────────────────────────┐
                  │  splitFinishedSentences(buffer)     │
                  │   • returns sentences ending in     │
                  │     . ! ? or hard newline           │
                  │   • leaves trailing fragment        │
                  │     in the buffer                   │
                  └─────────────┬───────────────────────┘
                                │ for each finished sentence
                                ▼
                ┌──────────────────────────────────────┐
                │  recently-judged cache hit?          │
                │   yes → skip                         │
                │   no  → CHECK_SENTENCE to SW         │
                └─────────────┬────────────────────────┘
                              │
                              ▼
                  ┌────────────────────────┐
                  │ Service worker         │
                  │  • LT API call         │
                  │  • returns matches[]   │
                  └────────┬───────────────┘
                           ▼
              matches.length === 0 ? → CELEBRATE   (DING + ✨ + confetti)
              matches.length  >  0 ? → SHAME       (meme spray on field)
```

### Pipeline rules

- **Per-field buffer**, keyed by a stable element id assigned by the content script on first interaction.
- **Sentence boundary** = `[.!?]\s+` OR a hard newline. Abbreviations ("Dr.", "etc.") may produce false sentence ends — accepted for v1.
- **Idle debounce** = 800ms. Reset on every keystroke. On fire, extract *all* finished sentences in one pass.
- **Recently-judged LRU cache** (~50 entries per field, in-memory): if user backspaces and retypes the same sentence, do not recheck. Hash key = lowercased + whitespace-collapsed text.
- **Mid-edit cancellation:** if user types again while a check is in flight for that field, cancel the pending verdict via `AbortController`.
- **Audio unlock:** Chrome blocks `Audio.play()` until page user gesture. Typing in the field qualifies, so first-keystroke audio works in same-tab content scripts.

## Mistake UX (nuclear meme spray)

```
SHAME { sentence, matches[], fieldEl } received
  │
  ▼
1. Lock the field
   • textarea/input → readonly=true
   • contenteditable → contenteditable=false
   • Save tabIndex (set to -1) and selection range for restore

2. Mount overlay (Shadow DOM, full viewport)
   • z-index: 2147483646 (just below browser UI)
   • Backdrop: rgba(0,0,0,0.55)
   • 8–12 memes randomly placed, slight rotation, drop-in animation
     (~150ms each, staggered)
   • Memes pulled from service worker's prefetched queue

3. Show FIX CARD (single, centered)
   ┌─────────────────────────────────────────┐
   │              😬  YOU TYPED              │
   │                                         │
   │  "I recieved my package and it are     │
   │   broken."                              │
   │                                         │
   │  • recieved → received                  │
   │  • are → is (subject-verb agreement)    │
   │                                         │
   │  Type the corrected sentence to escape. │
   │                                         │
   │  ⌨  [ inline editable mirror field   ]  │
   │                                         │
   │  ░ ░ ░ ░ kill-switch: type "uncle"      │
   └─────────────────────────────────────────┘

4. Force focus into the mirror field
   • User retypes the corrected sentence in the mirror
   • Live re-check on idle (~400ms — faster than normal)
   • Clean → unlock original field, replace its sentence with the
     mirror text via the host element's input event (so frameworks
     like React/Slate/Lexical update their state), dismiss overlay,
     play DING
   • Still dirty → red shake on mirror field, mistake list updates
     beneath, memes stay

5. Kill switch ("uncle")
   • If user types the safe word in the mirror, overlay dismisses,
     extension disables for the current hostname for the rest of the
     browser session, toolbar icon flips to "muted on this site"
```

### Why a mirror field

The host page's textarea or contenteditable may live inside a complex framework (React, Slate, Lexical, Draft.js, ProseMirror). Reaching in and editing the DOM directly without breaking the framework's internal state is unreliable. The mirror field gives us a clean editing surface; on success we write the corrected sentence back to the original, replacing only the offending sentence (preserving surrounding text), and dispatching the host element's normal input event so frameworks update their state.

**Framework-aware write implementation note (for the planner):**
- Plain `<input>`/`<textarea>` controlled by React: setting `.value` directly is silently overridden by React's controlled-input pattern. Use the prototype's native value setter (`Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, newValue)`) and then dispatch `new Event('input', { bubbles: true })`. This is the standard workaround.
- For `contenteditable`: replace the offending sentence's text node range, then dispatch `new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText', data: newText })`. ProseMirror, Slate, Lexical all observe `input` and reconcile.
- For Draft.js (legacy, used in some Twitter/X paths): may need a `beforeinput` event before `input`. Validate during E2E pass.

### Edge cases

- Tab closed during spray → no harm; nothing persists
- Ambiguous suggestions → render as bullets, no auto-pick
- Host field destroyed mid-spray (page nav) → overlay self-dismisses on next animation frame
- Frame lost focus during spray → overlay stays mounted; resumes on focus

## Celebration UX (DING)

```
CELEBRATE { fieldEl, sentenceRange } received
  │
  ▼
1. Compute anchor
   • Range.getBoundingClientRect() at end of cleaned sentence
   • Anchor = top-right corner of that rect

2. Mount tiny overlay (Shadow DOM, position:fixed at anchor)
   • "Nice ✨" chip (60–80px wide, friendly background)
   • 6 confetti particles emitted in a 90° arc upward-right
   • CSS keyframes (transform translate + rotate + opacity)
   • Total animation ~600ms, then self-removes

3. Play audio
   • Stack: ding.mp3 (200ms, 0.6 volume) + cheer.mp3 (500ms, 0.4 volume)
   • Bundled MP3, ~30KB each
   • Singleton HTMLAudioElement pool (one per file, restarts via .currentTime = 0)
   • Respects per-site mute, global mute, system muted state
```

### Anti-fatigue cap

- Maximum 1 DING per 1.5 seconds. If two clean sentences land within 1.5s, the second is silent (visual only).
- Sound is gated by per-site mute and global mute settings.

## Field eligibility, per-site rules, kill switch

### Field eligibility (auto-skip)

| Element / situation | Skipped? |
|---|---|
| `<input type="password">` | Always |
| `<input type="email\|url\|number\|tel\|search\|hidden">` | Always |
| `<input>` with `autocomplete` containing `password`, `cc-`, `one-time-code` | Always |
| Element with `aria-label` matching `/password\|otp\|2fa\|cvv\|card.*number/i` | Always |
| Inside a known code editor: `.cm-content`, `.monaco-editor`, `.ace_editor` | Always |
| Inside cross-origin `<iframe>` | Always (cannot inject) |
| Element with `data-spellcheck-shame="off"` | Always (explicit opt-out) |
| Field with <10 chars typed | Skipped until threshold |
| Plain `<textarea>`, `<input type="text\|null">` | Eligible |
| `contenteditable="true"` | Eligible (with framework safeguards) |

A `MutationObserver` on the document re-evaluates eligibility for fields whose attributes change after page load.

### Per-site state, three levels

1. **Global enable** (default ON) — toolbar popup master switch
2. **Mode** — `denylist` (default; runs everywhere except sites turned off) or `allowlist` (runs only on opted-in sites). Configurable in options.
3. **Session disable** — kill switch; lasts until browser restart.

### Kill switch surfaces

- **Safe word** in the mirror field. Default `"uncle"`, configurable. Case-insensitive, whitespace-tolerant. → instant disable for hostname for the session, overlay dismisses.
- **Toolbar popup button** "Mute this site for the session" — same effect.
- **Keyboard shortcut** `Ctrl+Shift+U` (`Cmd+Shift+U` on Mac) via `chrome.commands` — global panic button, mutes the active tab's hostname.

### Storage

- Per-site permanent toggles, settings (language, volume, mode, safe word) → `chrome.storage.sync`
- Session disables → `chrome.storage.session` (cleared on browser restart, MV3 native)

## External APIs

### LanguageTool

- **Endpoint:** `POST https://api.languagetool.org/v2/check`
- **Free tier:** 20 req/min, 80 req/hour, 75KB max per request
- **Request:** `text` (the sentence), `language` (`en-US` from settings), `disabledRules` (style rules excluded — final list in implementation)
- **Response:** `{ matches: [{ message, shortMessage, replacements: [{value}], offset, length, rule: { id, category } }] }`

**Rate-limit & resilience:**
- **Token bucket**, 20 tokens, refilled to full every 60s. Empty → drop check + show rate-limit toast.
- **Per-tab in-flight cap**, max 1. New checks abort previous via `AbortController`.
- **429 / 5xx** → exponential backoff (2s, 4s, 8s capped). During backoff, drop checks + show offline toast.
- **No batching v1.** One sentence = one request.

### Meme API

- **Primary:** `https://meme-api.com/gimme` (random meme JSON)
- **Fallback:** `https://api.imgflip.com/get_memes` (template list, pick random)
- **Final fallback:** ~6 memes bundled in `assets/memes/`
- **Prefetch queue** of size 12 in service worker. Image URLs preloaded via `new Image()` so they're in the HTTP cache when sprayed.
- **Drain & top-up:** content script asks for N memes, SW pops N (or fewer + immediate refetch), asynchronously refills back to 12.
- **Cold start:** prefetch 12 on extension install / browser startup.

### Toasts on rate limit / outage

- Mounted in Shadow DOM, top-right of viewport, ~280px wide, non-blocking.
- Rate-limit copy: `🚦 Spell-shame paused — LanguageTool said slow down. Resuming in 0:42` (live countdown driven by token bucket's next-refill time).
- Backoff copy: `🚦 Spell-shame offline — retrying in 0:08`.
- Auto-dismisses when checks resume.
- Per-tab; deduped if same toast already up.

### What we never persist

- No user-typed text in `chrome.storage`. Sentences are sent to LT and forgotten.
- No log file, no telemetry, no remote server.

## Privacy and Chrome Web Store readiness

### Permissions in manifest

| Permission | Purpose | Reviewer justification |
|---|---|---|
| `host_permissions: ["<all_urls>"]` | Detect text input on any site the user enables | "Required to detect text input across all sites the user chooses to use the extension on. Behavior is gated by the per-site denylist." |
| `storage` | Settings, per-site toggles, session mute | "Stores user preferences only. No user-typed text is ever stored." |
| `commands` | Panic-button keyboard shortcut | "Provides Ctrl+Shift+U to immediately mute on the active tab." |
| `action` | Toolbar popup | (standard) |

Not requested: `tabs`, `activeTab`, `cookies`, `webRequest`, `scripting` (we use static `content_scripts` declaration).

### Privacy policy

Hosted at a public URL (GitHub Pages or similar). Outline:

1. **What we collect from your device:** completed sentences from text fields you type into on enabled sites.
2. **What we send and where:** sentence text → `api.languagetool.org`; meme requests → `meme-api.com` (no user data).
3. **What we store on your device:** settings only.
4. **What we store on our servers:** nothing — there is no server.
5. **What we share with third parties:** only as described.
6. **How to opt out:** disable globally, per-site, or via safe word.
7. **Contact:** maintainer email + GitHub.

### Sensitive-data safeguards

- §5 skip rules applied at field discovery and on every relevant attribute mutation.
- We never capture text that hasn't yet completed a sentence — the buffer holds in-progress text but is never transmitted until a sentence terminator fires.
- Leading/trailing whitespace stripped before sending.

### Store listing assets needed

- 128px and 48px icons
- 1280×800 promo screenshot (the meme spray)
- Short description (~132 chars)
- Long description with feature list
- Category: Productivity
- Single purpose: "Provide entertainment-themed grammar checking"

## Testing strategy

### Unit (Vitest, fast, no browser)

- `sentenceBuffer.ts` — finished-sentence splitting against a corpus (abbreviations, multiple terminators, unicode, line breaks)
- `recentlyJudgedCache.ts` — LRU eviction, normalized hashing
- `tokenBucket.ts` — refill timing, drop semantics
- `fieldEligibility.ts` — every row of the eligibility table
- `safeWord.ts` — case-insensitive, whitespace-tolerant detection
- `languageToolClient.ts` — request shape, error → toast mapping (mock fetch)
- `memeQueue.ts` — drain + top-up, sequential and concurrent demand (mock fetch)

### Integration (Vitest + jsdom)

- Service worker ↔ content script messaging contract: fake content emits `CHECK_SENTENCE`, asserts the right LT call, simulates response, asserts back the right verdict event.
- Per-tab settings read/write through `chrome.storage` (with mock).

### End-to-end (Playwright, real Chromium with extension loaded)

Five canonical flows:
1. **Happy path** — clean sentence → DING audio attempted (mock), Nice ✨ chip mounts, no overlay
2. **Mistake path** — misspelled sentence → meme spray, original locked, mirror focused, retype clean → overlay dismisses, original updated, DING fires
3. **Kill switch path** — during spray, type "uncle" → overlay dismisses, hostname in session denylist, no further sprays
4. **Rate-limit toast path** — mocked LT 429 → toast with countdown → bucket refills → toast disappears
5. **Field skip path** — `<input type="password">` → no input watching, no spray

Fixtures in `tests/e2e/fixtures/`: plain textarea, contenteditable, password input, fake CodeMirror. We do not test against real Twitter/Gmail in CI.

### Manual checklist (before each store submission)

Run on real sites:
- Twitter/X compose box
- Gmail compose body
- GitHub PR description
- Reddit comment box
- Google Docs (verify we skip cleanly — canvas-rendered)
- Notion page (verify still works — ProseMirror)

LT and meme APIs are mocked in unit + integration; E2E uses MSW to intercept fetch in the service worker.

## Open questions for implementation phase

- Final list of LanguageTool style rules to disable
- Exact font/styling of the mirror field
- Exact memes for bundled fallback set
- Audio clip selection from freesound.org

These do not block the implementation plan; they are choices to make during build.

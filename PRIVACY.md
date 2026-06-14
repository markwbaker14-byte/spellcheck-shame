# Spellcheck Shame — Privacy Policy

Last updated: 2026-05-09.

## What we collect from your device

When the extension is enabled on a site, completed sentences from text fields
you type into are read into memory in the extension's content script. A
"completed sentence" is text terminated by `.`, `!`, `?`, or a hard newline.

## What we send and where

- **Sentence text** is sent to `https://api.languagetool.org/v2/check` for
  spelling and grammar analysis. Use of the LanguageTool API is governed
  by [LanguageTool's privacy policy](https://languagetool.org/legal/privacy).
- **Meme requests** are made to `https://meme-api.com/gimme` and
  (as fallback) `https://api.imgflip.com/get_memes`. These requests do
  not contain any user-typed data.

## What we store on your device

Only your settings: language, volume, mute state, per-site enable/disable
list, and your safe word. We never store the text you type.

## What we store on our servers

Nothing. The extension has no backend. We operate no server.

## What we share with third parties

Only the data described above, only with the services listed.

## How to opt out

- Disable the extension globally from the toolbar popup or `chrome://extensions`.
- Disable for a specific site from the toolbar popup.
- Press `Ctrl+Shift+U` (or `Cmd+Shift+U` on macOS) to mute the active
  site for the rest of the browser session.
- Type your configured safe word in the meme-spray mirror field to
  immediately mute the active site for the session.

## Sensitive fields we never read

- Password fields (`<input type="password">`)
- Email, URL, number, telephone, search, and hidden inputs
- Inputs with `autocomplete` containing `password`, `cc-`, or `one-time-code`
- Fields whose `aria-label` matches passwords, OTP, 2FA, CVV, or card numbers
- Code editor surfaces (CodeMirror, Monaco, Ace)
- Any element with `data-spellcheck-shame="off"`

## Contact

Questions? Open an issue at <https://github.com/markwbaker14-byte/spellcheck-shame> or
email hi@mark-baker-studio.com.

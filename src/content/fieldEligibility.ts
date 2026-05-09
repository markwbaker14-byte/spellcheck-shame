const SKIPPED_INPUT_TYPES = new Set(["password", "email", "url", "number", "tel", "search", "hidden"]);
const SKIPPED_AUTOCOMPLETE = /(?:^|\s)(?:password|cc-|one-time-code)/i;
const SENSITIVE_LABEL = /password|otp|2fa|cvv|card.*number/i;
const CODE_EDITOR_SELECTORS = [".cm-content", ".monaco-editor", ".ace_editor"];

export function isEligible(el: Element | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;

  if (el.dataset.spellcheckShame === "off") return false;

  if (el instanceof HTMLInputElement) {
    if (SKIPPED_INPUT_TYPES.has(el.type.toLowerCase())) return false;
    const ac = el.getAttribute("autocomplete");
    if (ac && SKIPPED_AUTOCOMPLETE.test(ac)) return false;
  } else if (el instanceof HTMLTextAreaElement) {
    // OK
  } else if (el.isContentEditable || el.getAttribute("contenteditable") === "true") {
    // OK
  } else {
    return false;
  }

  const label = el.getAttribute("aria-label");
  if (label && SENSITIVE_LABEL.test(label)) return false;

  for (const sel of CODE_EDITOR_SELECTORS) {
    if (el.closest(sel)) return false;
  }

  return true;
}

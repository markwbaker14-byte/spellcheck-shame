import { describe, it, expect } from "vitest";
import { isEligible } from "../../src/content/fieldEligibility";

function el(html: string): HTMLElement {
  const div = document.createElement("div");
  div.innerHTML = html.trim();
  return div.firstElementChild as HTMLElement;
}

describe("isEligible", () => {
  it("eligible: plain textarea", () => {
    expect(isEligible(el(`<textarea></textarea>`))).toBe(true);
  });
  it("eligible: input type=text", () => {
    expect(isEligible(el(`<input type="text">`))).toBe(true);
  });
  it("eligible: input with no type (defaults to text)", () => {
    expect(isEligible(el(`<input>`))).toBe(true);
  });
  it("eligible: contenteditable=true", () => {
    expect(isEligible(el(`<div contenteditable="true"></div>`))).toBe(true);
  });
  it("rejects password input", () => {
    expect(isEligible(el(`<input type="password">`))).toBe(false);
  });
  it.each(["email", "url", "number", "tel", "search", "hidden"])(
    "rejects input type=%s",
    (type) => {
      expect(isEligible(el(`<input type="${type}">`))).toBe(false);
    }
  );
  it("rejects input with autocomplete=cc-number", () => {
    expect(isEligible(el(`<input type="text" autocomplete="cc-number">`))).toBe(false);
  });
  it("rejects input with autocomplete containing one-time-code", () => {
    expect(isEligible(el(`<input type="text" autocomplete="one-time-code">`))).toBe(false);
  });
  it("rejects fields with sensitive aria-label", () => {
    expect(isEligible(el(`<input aria-label="Card CVV">`))).toBe(false);
    expect(isEligible(el(`<input aria-label="OTP code">`))).toBe(false);
    expect(isEligible(el(`<input aria-label="Your password please">`))).toBe(false);
  });
  it("rejects fields inside known code editors", () => {
    const wrapper = el(`<div class="cm-content"><div contenteditable="true"></div></div>`);
    expect(isEligible(wrapper.firstElementChild as HTMLElement)).toBe(false);
  });
  it("rejects fields with explicit opt-out attribute", () => {
    expect(isEligible(el(`<textarea data-spellcheck-shame="off"></textarea>`))).toBe(false);
  });
});

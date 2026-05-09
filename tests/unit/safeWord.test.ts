import { describe, it, expect } from "vitest";
import { matchesSafeWord } from "../../src/content/safeWord";

describe("matchesSafeWord", () => {
  it("matches case-insensitively", () => {
    expect(matchesSafeWord("uncle", "uncle")).toBe(true);
    expect(matchesSafeWord("UNCLE", "uncle")).toBe(true);
    expect(matchesSafeWord("Uncle", "uncle")).toBe(true);
  });
  it("tolerates surrounding whitespace", () => {
    expect(matchesSafeWord("  uncle  ", "uncle")).toBe(true);
    expect(matchesSafeWord("\nuncle\n", "uncle")).toBe(true);
  });
  it("rejects when safe word is part of a longer string", () => {
    expect(matchesSafeWord("uncle phil", "uncle")).toBe(false);
    expect(matchesSafeWord("the uncle", "uncle")).toBe(false);
  });
  it("rejects empty input regardless of safe word", () => {
    expect(matchesSafeWord("", "uncle")).toBe(false);
    expect(matchesSafeWord("   ", "uncle")).toBe(false);
  });
});

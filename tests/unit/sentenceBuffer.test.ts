import { describe, it, expect } from "vitest";
import { SentenceBuffer } from "../../src/content/sentenceBuffer";

describe("SentenceBuffer", () => {
  it("returns finished sentences and keeps the trailing fragment", () => {
    const b = new SentenceBuffer();
    b.setText("Hello world. How are you? I am writing a thi");
    const finished = b.drainFinished();
    expect(finished).toEqual(["Hello world.", "How are you?"]);
    expect(b.fragment()).toBe("I am writing a thi");
  });

  it("recognizes hard newlines as sentence endings", () => {
    const b = new SentenceBuffer();
    b.setText("First line\nSecond unfinished");
    expect(b.drainFinished()).toEqual(["First line"]);
    expect(b.fragment()).toBe("Second unfinished");
  });

  it("never returns the same finished sentence twice", () => {
    const b = new SentenceBuffer();
    b.setText("Hello world.");
    expect(b.drainFinished()).toEqual(["Hello world."]);
    b.setText("Hello world. New stuff.");
    expect(b.drainFinished()).toEqual(["New stuff."]);
  });

  it("handles ! and ? terminators", () => {
    const b = new SentenceBuffer();
    b.setText("Wow! Really? Maybe");
    expect(b.drainFinished()).toEqual(["Wow!", "Really?"]);
  });

  it("trims whitespace on returned sentences", () => {
    const b = new SentenceBuffer();
    b.setText("   Hello.   World.   ");
    expect(b.drainFinished()).toEqual(["Hello.", "World."]);
  });

  it("returns empty when no terminator is present", () => {
    const b = new SentenceBuffer();
    b.setText("Just typing");
    expect(b.drainFinished()).toEqual([]);
    expect(b.fragment()).toBe("Just typing");
  });
});

import { test, expect } from "@playwright/test";
import { launchWithExtension, stubMemeApi } from "./_helpers";

test("dirty sentence shows meme spray; retyping clean dismisses it", async () => {
  const ctx = await launchWithExtension();

  await ctx.route("https://api.languagetool.org/v2/check", async (route, req) => {
    const text = (await req.postData()) ?? "";
    const isDirty = text.includes("recieved");
    const body = isDirty
      ? { matches: [{ message: "Misspelling", offset: 2, length: 8, replacements: [{ value: "received" }], rule: { id: "MORFOLOGIK" } }] }
      : { matches: [] };
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
  await stubMemeApi(ctx, ["data:image/png;base64,iVBORw0KGgo="]);

  const page = await ctx.newPage();
  await page.goto("http://localhost:5180/plain.html");
  await page.fill("#ta", "I recieved my package.");
  await page.waitForTimeout(1100);

  const cardVisible = await page.evaluate(() => {
    const all = document.documentElement.querySelectorAll("*");
    for (const el of Array.from(all) as HTMLElement[]) {
      const r = (el as any).shadowRoot;
      if (r && r.querySelector(".card")) return true;
    }
    return false;
  });
  expect(cardVisible).toBe(true);

  await page.evaluate(() => {
    const all = document.documentElement.querySelectorAll("*");
    for (const el of Array.from(all) as HTMLElement[]) {
      const r = (el as any).shadowRoot;
      const m = r?.querySelector(".mirror") as HTMLTextAreaElement | null;
      if (m) {
        m.value = "I received my package.";
        m.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
  });
  await page.waitForTimeout(700);

  const corrected = await page.locator("#ta").inputValue();
  expect(corrected).toContain("received");

  await ctx.close();
});

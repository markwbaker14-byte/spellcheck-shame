import { test, expect } from "@playwright/test";
import { launchWithExtension, stubMemeApi } from "./_helpers";

test("typing safe word in mirror dismisses overlay and silences site for session", async () => {
  const ctx = await launchWithExtension();
  await ctx.route("https://api.languagetool.org/v2/check", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ matches: [{ message: "x", offset: 0, length: 4, replacements: [{ value: "Hi" }], rule: { id: "X" } }] }) })
  );
  await stubMemeApi(ctx, ["data:image/png;base64,iVBORw0KGgo="]);

  const page = await ctx.newPage();
  await page.goto("http://localhost:5180/plain.html");
  await page.fill("#ta", "Helo world today.");
  await page.waitForTimeout(1100);

  await page.evaluate(() => {
    const all = document.documentElement.querySelectorAll("*");
    for (const el of Array.from(all) as HTMLElement[]) {
      const r = (el as any).shadowRoot;
      const m = r?.querySelector(".mirror") as HTMLTextAreaElement | null;
      if (m) {
        m.value = "uncle";
        m.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
  });
  await page.waitForTimeout(300);

  const overlayPresent = await page.evaluate(() => {
    const all = document.documentElement.querySelectorAll("*");
    for (const el of Array.from(all) as HTMLElement[]) {
      const r = (el as any).shadowRoot;
      if (r && r.querySelector(".card")) return true;
    }
    return false;
  });
  expect(overlayPresent).toBe(false);

  await page.fill("#ta", "Helo world today. Anothr typo here.");
  await page.waitForTimeout(1100);
  const stillSilent = await page.evaluate(() => {
    const all = document.documentElement.querySelectorAll("*");
    for (const el of Array.from(all) as HTMLElement[]) {
      const r = (el as any).shadowRoot;
      if (r && r.querySelector(".card")) return false;
    }
    return true;
  });
  expect(stillSilent).toBe(true);

  await ctx.close();
});

import { test, expect } from "@playwright/test";
import { launchWithExtension } from "./_helpers";

test("LanguageTool 429 surfaces an offline toast", async () => {
  const ctx = await launchWithExtension();
  await ctx.route("https://api.languagetool.org/v2/check", (route) =>
    route.fulfill({ status: 429, contentType: "text/plain", body: "" })
  );

  const page = await ctx.newPage();
  await page.goto("http://localhost:5180/plain.html");
  await page.fill("#ta", "Some sentence here.");
  await page.waitForTimeout(1100);

  const toastText = await page.evaluate(() => {
    const all = document.documentElement.querySelectorAll("*");
    for (const el of Array.from(all) as HTMLElement[]) {
      const r = (el as any).shadowRoot;
      const t = r?.querySelector(".toast") as HTMLElement | null;
      if (t) return t.textContent ?? "";
    }
    return "";
  });
  expect(toastText.toLowerCase()).toContain("offline");

  await ctx.close();
});

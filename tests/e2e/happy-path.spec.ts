import { test, expect } from "@playwright/test";
import { launchWithExtension, stubLT, stubMemeApi } from "./_helpers";

test("clean sentence triggers Nice chip overlay", async () => {
  const ctx = await launchWithExtension();
  await stubLT(ctx, { matches: [] });
  await stubMemeApi(ctx, ["data:image/png;base64,iVBORw0KGgo="]);

  const page = await ctx.newPage();
  await page.goto("http://localhost:5180/plain.html");
  await page.fill("#ta", "Hello world today.");
  await page.waitForTimeout(1100);

  const chipText = await page.evaluate(() => {
    function walk(root: ShadowRoot | Document | DocumentFragment): string {
      const found = (root as any).querySelector?.(".chip") as HTMLElement | null;
      if (found) return found.textContent ?? "";
      const all = (root as any).querySelectorAll?.("*") ?? [];
      for (const el of Array.from(all) as HTMLElement[]) {
        if ((el as any).shadowRoot) {
          const inner = walk((el as any).shadowRoot);
          if (inner) return inner;
        }
      }
      return "";
    }
    return walk(document);
  });
  expect(chipText).toContain("Nice");

  await ctx.close();
});

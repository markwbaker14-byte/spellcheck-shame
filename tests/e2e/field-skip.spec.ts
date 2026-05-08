import { test, expect } from "@playwright/test";
import { launchWithExtension, stubMemeApi } from "./_helpers";

test("password input does not trigger any check", async () => {
  const ctx = await launchWithExtension();

  const ltCalls: number[] = [];
  await ctx.route("https://api.languagetool.org/v2/check", async (route) => {
    ltCalls.push(Date.now());
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ matches: [] }) });
  });
  await stubMemeApi(ctx, ["data:image/png;base64,iVBORw0KGgo="]);

  const page = await ctx.newPage();
  await page.goto("http://localhost:5180/password.html");
  await page.fill("#pw", "MyPassword123!");
  await page.waitForTimeout(1500);

  expect(ltCalls.length).toBe(0);

  await ctx.close();
});

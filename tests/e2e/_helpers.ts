import { chromium, type BrowserContext } from "@playwright/test";
import path from "node:path";

const EXT_PATH = path.resolve("dist");

export async function launchWithExtension(): Promise<BrowserContext> {
  return await chromium.launchPersistentContext("", {
    headless: false,
    args: [
      `--disable-extensions-except=${EXT_PATH}`,
      `--load-extension=${EXT_PATH}`,
      "--no-sandbox",
    ],
  });
}

export async function getServiceWorker(ctx: BrowserContext) {
  const [sw] = ctx.serviceWorkers();
  if (sw) return sw;
  return await ctx.waitForEvent("serviceworker", { timeout: 10_000 });
}

export async function stubLT(ctx: BrowserContext, response: unknown, status = 200): Promise<void> {
  await ctx.route("https://api.languagetool.org/v2/check", (route) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(response) })
  );
}

export async function stubMemeApi(ctx: BrowserContext, urls: string[]): Promise<void> {
  let i = 0;
  await ctx.route("https://meme-api.com/gimme", (route) => {
    const url = urls[i++ % urls.length];
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ url }) });
  });
}

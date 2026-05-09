import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 30_000,
  expect: { timeout: 5_000 },
  use: { baseURL: "http://localhost:5180" },
  webServer: {
    command: "npx http-server tests/e2e/fixtures -p 5180 --silent",
    port: 5180,
    reuseExistingServer: true,
  },
});

import { defineConfig, devices } from "@playwright/test"
import { e2e } from "./e2e/env"

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  use: { trace: "retain-on-failure" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: e2e.startBlog
    ? {
        command: "bun run dev:blog",
        url: e2e.blog,
        reuseExistingServer: true,
        timeout: 60_000,
      }
    : undefined,
})

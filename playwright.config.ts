import { defineConfig, devices } from "@playwright/test";
import { rootPath } from "./e2e/helpers";

const PORT = 4400;

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  // CI: a worker for every core of the runner (the default is half of them).
  workers: process.env.CI ? "100%" : undefined,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: { baseURL: `http://localhost:${PORT}${rootPath}`, trace: "retain-on-failure" },
  webServer: {
    command: `pnpm build && pnpm astro preview --port ${PORT} --ignore-lock`,
    url: `http://localhost:${PORT}${rootPath}`,
    reuseExistingServer: false,
    // The site is built for a base path, so that a link that forgets the base fails a test.
    env: { PUBLIC_SITE_URL: `http://localhost:${PORT}${rootPath}` },
    timeout: 180_000,
  },
  projects: [
    // The phone layout's tests run on the phone only, everything else on the desktop.
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: /mobile\.spec\.ts/ },
    { name: "phone", use: { ...devices["Pixel 7"] }, testMatch: /mobile\.spec\.ts/ },
  ],
});

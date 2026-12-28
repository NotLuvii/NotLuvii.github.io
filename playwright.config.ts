import { defineConfig, devices } from "@playwright/test";

/** End-to-end tests against the built site (`npm run build` first). Set PW_CHROMIUM_PATH to use an installed Chromium. */
const executablePath = process.env.PW_CHROMIUM_PATH;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  // Each lap page draws with the software renderer, which is itself multi-threaded: past 4 at once they
  // starve each other and the run gets slower, not faster. CI's machines are small, so one at a time there
  // (the workflow spreads the tests over twenty of them), with more time for each.
  workers: process.env.CI ? 1 : 4,
  timeout: process.env.CI ? 300_000 : 60_000,
  // How long to wait for what must come in the end: a processor drawing several laps at once is slow to it.
  expect: { timeout: 15_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:4174",
    launchOptions: executablePath ? { executablePath } : undefined,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: { command: "npx vite preview --port 4174 --strictPort", port: 4174, reuseExistingServer: !process.env.CI },
});

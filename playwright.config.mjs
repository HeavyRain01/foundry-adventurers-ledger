import { join } from "node:path";
import { defineConfig } from "@playwright/test";
import { storageRoot } from "./tools/integration/storage.mjs";

const channel = process.env.E2E_BROWSER_CHANNEL;
const storage = storageRoot();

export default defineConfig({
  testDir: "./tests/integration",
  testMatch: "**/*.spec.js",
  fullyParallel: true,
  workers: 4,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  projects: [
    {
      name: "workflows",
      testIgnore: [
        "**/isolation.spec.js",
        "**/pf2e*.spec.js",
        "**/sf2e*.spec.js",
        "**/witcher*.spec.js",
        "**/coc7*.spec.js",
      ],
    },
    { name: "coc7-payments", testMatch: "**/coc7*.spec.js", use: { systemId: "CoC7" } },
    { name: "pf2e-payments", testMatch: "**/pf2e*.spec.js", use: { systemId: "pf2e" } },
    { name: "sf2e-payments", testMatch: "**/sf2e*.spec.js", use: { systemId: "sf2e" } },
    {
      name: "witcher-payments",
      testMatch: "**/witcher*.spec.js",
      use: { systemId: "TheWitcherTRPG" },
    },
    { name: "isolation", testMatch: "**/isolation.spec.js", fullyParallel: false },
  ],
  outputDir: join(storage, "test-results"),
  reporter: [
    ["list"],
    ["html", { open: "never", outputFolder: join(storage, "playwright-report") }],
  ],
  use: {
    channel: channel === "shell" ? undefined : channel || "chromium",
    actionTimeout: 15_000,
    viewport: { width: 1440, height: 1000 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions: { args: ["--enable-unsafe-swiftshader"] },
  },
});

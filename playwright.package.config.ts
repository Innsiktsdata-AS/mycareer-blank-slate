import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/browser",
  workers: 1,
  reporter: "list",
  use: { channel: "chrome", headless: true, viewport: { width: 1440, height: 1000 } },
  outputDir: "/tmp/karrierenmin-package-playwright",
});

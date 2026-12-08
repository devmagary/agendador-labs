import { defineConfig, devices } from "@playwright/test";

if (!process.env.NO_PROXY) {
  process.env.NO_PROXY = "127.0.0.1,localhost";
}

const PORT = Number(process.env.PLAYWRIGHT_PORT || 3105);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const WEB_SERVER_COMMAND =
  process.env.PLAYWRIGHT_WEB_SERVER_CMD ||
  (process.env.CI
    ? `node node_modules/next/dist/bin/next start -H 127.0.0.1 -p ${PORT}`
    : `node node_modules/next/dist/bin/next dev -H 127.0.0.1 -p ${PORT}`);

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "desktop-chromium",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "mobile-chromium",
      use: { ...devices["Pixel 7"] },
    },
  ],
  webServer:
    process.env.PLAYWRIGHT_EXTERNAL_SERVER === "1"
      ? undefined
      : {
          command: WEB_SERVER_COMMAND,
          port: PORT,
          reuseExistingServer: false,
          timeout: 120 * 1000,
          env: {
            NEXT_PUBLIC_E2E_MOCK: "true",
            NEXT_PUBLIC_FIREBASE_API_KEY: "demo-api-key",
            NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "demo.firebaseapp.com",
            NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-project",
            NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: "demo.appspot.com",
            NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: "12345",
            NEXT_PUBLIC_FIREBASE_APP_ID: "1:12345:web:12345",
          },
        },
});

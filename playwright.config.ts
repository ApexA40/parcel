/**
 * Browser tests against sample data (npm run e2e). They start their own dev server in mock mode,
 * so nothing ever reaches a real backend.
 */
import { defineConfig, devices } from "@playwright/test";

const PORT = 4317;

export default defineConfig({
    testDir: "e2e",
    testMatch: "**/*.e2e.ts",
    timeout: 60_000,
    expect: { timeout: 10_000 },
    fullyParallel: true,
    retries: process.env.CI ? 1 : 0,
    reporter: process.env.CI ? "github" : "list",
    use: {
        baseURL: `http://localhost:${PORT}`,
        trace: "retain-on-failure",
        ...devices["Desktop Chrome"],
    },
    webServer: {
        command: `npx vite --mode mock --port ${PORT} --strictPort`,
        url: `http://localhost:${PORT}`,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
        env: { VITE_USE_MOCK_API: "true", VITE_API_BASE_URL: "http://mock.invalid/shortly" },
    },
});

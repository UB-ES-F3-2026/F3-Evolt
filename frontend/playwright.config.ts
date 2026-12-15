import { defineConfig, devices } from '@playwright/test'
import { API_URL, WEB_URL } from './e2e/env'

/**
 * E2E (TQA.2): the main flow of each story in a real browser against the real backend
 * in memory, with the seed (docs/qa.md §2 and §9). Every test starts from
 * `POST /api/dev/reset`, so the tests share one backend and run one after the other.
 * Playwright starts both servers.
 */
const apiPort = new URL(API_URL).port
const webPort = new URL(WEB_URL).port
// The backend runs from its virtualenv locally and from the system Python on CI.
const python = process.env.E2E_PYTHON ?? (process.platform === 'win32' ? '.venv\\Scripts\\python' : 'python')

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: WEB_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  // CI installs Playwright's Chromium. Locally, E2E_CHANNEL=chrome uses the Chrome you already have.
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], channel: process.env.E2E_CHANNEL } }],
  webServer: [
    {
      command: `${python} -m uvicorn app.main:app --port ${apiPort}`,
      cwd: '../backend',
      url: `${API_URL}/api/health`,
      env: { STORAGE: 'memory', ENABLE_DEV_ROUTES: 'true', FRONTEND_ORIGINS: WEB_URL },
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `npx vite --port ${webPort} --strictPort`,
      url: WEB_URL,
      env: { VITE_USE_MOCKS: 'false', VITE_API_URL: API_URL },
      reuseExistingServer: !process.env.CI,
    },
  ],
})

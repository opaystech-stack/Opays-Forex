import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';

/**
 * Configuration Playwright — tests E2E navigateur du frontend web OpaysBiz.
 *
 * Deux serveurs sont démarrés automatiquement :
 *  - Backend NestJS sur le port 3000 (NODE_ENV=test → base SQLite en mémoire, fraîche et
 *    déterministe, throttler relâché, providers IA/WhatsApp en mock).
 *  - Web Next.js sur le port 3100, configuré pour appeler l'API sur le port 3000.
 *
 * Le navigateur appelle l'API en cross-origin (3100 → 3000) ; CORS est activé côté backend.
 */
const BACKEND_PORT = 3000;
const WEB_PORT = 3100;
const BACKEND_URL = `http://localhost:${BACKEND_PORT}`;
const WEB_URL = `http://localhost:${WEB_PORT}`;

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [['list']],
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: WEB_URL,
    trace: 'on-first-retry',
    // L'URL de l'API est exposée aux tests pour le seeding (via la fixture `request`).
    extraHTTPHeaders: {},
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: 'npm run start:dev',
      cwd: path.resolve(__dirname, '..', 'backend'),
      url: `${BACKEND_URL}/health`,
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
      env: {
        NODE_ENV: 'test',
        BACKEND_PORT: String(BACKEND_PORT),
        CORS_ORIGIN: WEB_URL,
      },
    },
    {
      command: `npm run dev -- -p ${WEB_PORT}`,
      url: WEB_URL,
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
      env: {
        NEXT_PUBLIC_API_URL: BACKEND_URL,
      },
    },
  ],
});

/** URL de l'API backend, partagée par les tests pour préparer les données. */
export const API_URL = BACKEND_URL;

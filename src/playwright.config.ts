import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

// Workers inherit these, so the spec can read E2E_EMAIL / E2E_PASSWORD from src/.env.
if (existsSync('.env')) process.loadEnvFile('.env');

// Browser e2e against the Expo web build. The dev server is started for you.
// Needs src/.env (Supabase URL + anon key) and E2E_EMAIL / E2E_PASSWORD (see docs/setup.md).
export default defineConfig({
  testDir: './e2e',
  testMatch: '*.spec.ts',
  timeout: 60_000,
  workers: 1,
  reporter: [['list']],
  outputDir: 'e2e/.results',
  use: { baseURL: 'http://localhost:8081', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: {
    command: 'npx expo start --web --port 8081',
    url: 'http://localhost:8081',
    reuseExistingServer: true,
    timeout: 240_000,
  },
});

// Shared by the e2e scripts: loads src/.env (if present) and reads the test-account settings.
// Real environment variables win over the file. Never put real student credentials here.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const envFile = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

function need(name) {
  const v = process.env[name];
  if (!v) {
    console.error(`Missing ${name}. See "End-to-end tests" in docs/setup.md.`);
    process.exit(2);
  }
  return v;
}

export const SUPABASE_URL = need('EXPO_PUBLIC_SUPABASE_URL');
export const ANON_KEY = need('EXPO_PUBLIC_SUPABASE_ANON_KEY');
export const E2E_EMAIL = need('E2E_EMAIL');
export const E2E_PASSWORD = need('E2E_PASSWORD');

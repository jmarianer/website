import { defineConfig } from '@playwright/test';

// The SvelteKit apps are tested against a production preview build.
export default defineConfig({
  webServer: { command: 'npm run build && npm run preview', port: 4173 },
  testMatch: '**/*.e2e.{ts,js}'
});

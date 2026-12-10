import { defineConfig } from '@playwright/test'

const devUrl = process.env.PW_DEV_URL

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: devUrl || 'http://127.0.0.1:4173',
    channel: process.env.PW_CHANNEL || 'msedge',
    headless: true,
    viewport: { width: 1440, height: 900 },
  },
  webServer: devUrl
    ? undefined
    : {
        command: 'pnpm build && pnpm exec vite preview --host 127.0.0.1 --port 4173 --strictPort',
        url: 'http://127.0.0.1:4173',
        reuseExistingServer: false,
      },
})

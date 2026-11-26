import { defineConfig, devices } from '@playwright/test';
import { ESPERAS, LENTO_MS, URL_BASE } from './datos.js';

export default defineConfig({
  testDir: './pruebas',
  globalSetup: './preparacion-global.js',
  // Un solo worker y en orden: todas las pruebas comparten la misma base.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: ESPERAS.pruebaMs,
  expect: { timeout: ESPERAS.pantallaMs },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'reporte' }]],
  outputDir: 'resultados',
  use: {
    baseURL: URL_BASE,
    locale: 'es-AR',
    viewport: { width: 1280, height: 800 },
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    trace: 'retain-on-failure',
    launchOptions: { slowMo: LENTO_MS },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } }],
});

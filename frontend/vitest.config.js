import { defineConfig, mergeConfig } from 'vitest/config';
import configuracionVite from './vite.config.js';

export default mergeConfig(configuracionVite, defineConfig({
  test: {
    environment: 'happy-dom',
    include: ['tests-componentes/**/*.test.js'],
    setupFiles: ['tests-componentes/apoyo/entorno.js'],
    mockReset: true,
    unstubGlobals: true,
  },
}));

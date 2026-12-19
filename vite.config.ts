import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Ruta pública del proyecto en GitHub Pages: https://felipe-lobos.github.io/idle-words-web-v01/
  base: '/idle-words-web-v01/',
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});

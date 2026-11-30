/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  assetsInclude: ['**/*.glb', '**/*.ktx2', '**/*.exr', '**/*.hdr'],
  build: {
    target: 'es2022',
    // Rapier ships its WASM inlined (~2 MB). Debug tools are split out and lazy-loaded.
    chunkSizeWarningLimit: 4000,
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
})

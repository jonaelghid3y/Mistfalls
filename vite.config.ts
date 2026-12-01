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
    // the shareable web build is one page with its code inlined: no separate chunks to serve
    rollupOptions: process.env.VITE_EMBEDDED_GLTF ? { output: { inlineDynamicImports: true } } : {},
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
})

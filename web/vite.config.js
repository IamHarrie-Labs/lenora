import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  build: { outDir: '../dist', emptyOutDir: true, target: 'es2023', chunkSizeWarningLimit: 2000 },
  server: { port: 5199, strictPort: true, fs: { allow: ['..'] } },
})

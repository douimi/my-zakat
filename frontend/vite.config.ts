/// <reference types="vitest" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
  build: {
    // Optimize chunk splitting for better caching
    rollupOptions: {
      output: {
        manualChunks: {
          // Vendor chunks
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          // Reached only through the lazy components/WithStripe: giving pages only.
          'stripe-vendor': ['@stripe/stripe-js', '@stripe/react-stripe-js'],
          'query-vendor': ['react-query'],
          'ui-vendor': ['lucide-react'],
          // No hand-made "admin" chunk: listing admin pages here pulled the
          // components they share with public pages into it, and the homepage
          // then preloaded all ~390 kB of it (audit E16). Every admin page is
          // already its own lazy() chunk in App.tsx.
        },
      },
    },
    // Increase chunk size warning limit
    chunkSizeWarningLimit: 1000,
    // Enable minification with esbuild (faster than terser, built into Vite)
    minify: 'esbuild',
    // Enable source maps for production debugging (optional)
    sourcemap: false,
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: true,
  },
})
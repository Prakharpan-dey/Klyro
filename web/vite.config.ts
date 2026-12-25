/// <reference types="vitest/config" />
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import pkg from './package.json' with { type: 'json' }

// `npm run preview` serves the production build with the same CSP and
// Permissions-Policy as Amplify, so breakage shows up locally
const hosting = readFileSync('../customHttp.yml', 'utf8')
const csp = /value: "(default-src[^"]+)"/.exec(hosting)?.[1]
const permissions = /key: Permissions-Policy\s+value: (.+)/.exec(hosting)?.[1].trim()

/*
 * The host once answered requests for .wasm files with the home page, and
 * browsers were told to keep that answer for a year. The hash in a name only
 * changes with the file, so these live at a new address. The page and the
 * workers go by the same names, or a file both use would be stored twice.
 */
const assetFileNames = ({ names }: { names: string[] }) =>
  names.some((name) => name.endsWith('.wasm'))
    ? 'assets/wasm/[name]-[hash][extname]'
    : 'assets/[name]-[hash][extname]'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  preview: {
    headers: {
      ...(csp ? { 'Content-Security-Policy': csp } : {}),
      ...(permissions ? { 'Permissions-Policy': permissions } : {}),
    },
  },
  build: {
    /*
     * The app chunk is large on purpose: every tool shares one graph and it is
     * fetched only once a file is staged, never on the landing page. Raised
     * rather than left warning, so a real regression still shows up here.
     */
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      output: {
        assetFileNames,
        /*
         * The heavy readers only matter once a file is staged, so they are kept
         * out of the entry chunk: a visitor who reads the landing page and
         * leaves never downloads pdf.js or the office writers.
         */
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return
          // pdfjs and pdf-lib are already reached through import(), and naming
          // them here would pull the whole library in behind the one static
          // `?url` worker reference. Only the always-static vendors are grouped.
          if (id.includes('jszip') || id.includes('node-forge')) return 'archive'
          if (id.includes('react') || id.includes('scheduler')) return 'react'
        },
      },
    },
  },
  worker: {
    format: 'es',
    rolldownOptions: { output: { assetFileNames } },
  },
  test: {
    environment: 'node',
    // the first use of a formatter loads all of it, which a busy machine takes a while over
    testTimeout: 20_000,
  },
})

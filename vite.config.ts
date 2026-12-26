import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
// CUSTOMER_PREVIEW=site (the website) or customer (the feature plan) builds one preview with sample data into dist-customer; the live build never includes it.
const preview = process.env.CUSTOMER_PREVIEW ? { publicDir: false as const, build: { outDir: 'dist-customer', emptyOutDir: false, rollupOptions: { input: process.env.CUSTOMER_PREVIEW + '.html' } } } : {}
// Normal multi-file build for Cloudflare. SINGLEFILE=1 inlines everything into one HTML (used for the claude.ai demo).
export default defineConfig({ ...preview, plugins: [react(), ...(process.env.SINGLEFILE ? [viteSingleFile()] : [])] })

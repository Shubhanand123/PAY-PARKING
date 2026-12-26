import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
// CUSTOMER_PREVIEW=site (the customer website) or customer (the feature plan) builds one page with sample data into dist-customer.
const preview = process.env.CUSTOMER_PREVIEW ? { publicDir: false as const, build: { outDir: 'dist-customer', emptyOutDir: false, rollupOptions: { input: process.env.CUSTOMER_PREVIEW + '.html' } } } : {}
// SITE=1 builds the real customer website into dist-site. It is a separate website from the gate and Owner app.
const site = process.env.SITE ? { publicDir: false as const, build: { outDir: 'dist-site', rollupOptions: { input: 'site.html' } } } : {}
// Normal multi-file build for Cloudflare. SINGLEFILE=1 inlines everything into one HTML (used for the claude.ai demo).
export default defineConfig({ ...preview, ...site, plugins: [react(), ...(process.env.SINGLEFILE ? [viteSingleFile()] : [])] })

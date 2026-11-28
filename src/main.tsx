// Slow POS: lighter visuals
try { if (nativeApp || (navigator.hardwareConcurrency || 8) <= 4 || ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 2) document.documentElement.classList.add('lite') } catch { /* keep full */ }
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-700.css'
import '@fontsource/inter/latin-800.css'
import './tokens.css'
import './base.css'
import './app.css'
import './done.css'
import './fx.css'
import './pos.css'
import App from './App'
import { AppUpdate } from './AppUpdate'
import { UpdateBar } from './updater'
import { warmPrinter } from './print'
import { nativeApp } from './native'
createRoot(document.getElementById('root')!).render(<StrictMode><AppUpdate /><UpdateBar /><App /></StrictMode>)
// Offline copy of the app (public/sw.js): opens instantly and works with no internet. Website builds only.
if (import.meta.env.PROD && 'serviceWorker' in navigator && location.protocol === 'https:' && !location.hostname.startsWith('localhost')) {
  addEventListener('load', () => { void navigator.serviceWorker.register('./sw.js').catch(() => {}) })
}

if (nativeApp) warmPrinter() // the POS prints its own slips: get that ready in the background

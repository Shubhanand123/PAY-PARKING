import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Web } from './Web'
import './web.css'

const { api } = import.meta.env.MODE === 'demo' ? await import('./demo') : await import('./live')
createRoot(document.getElementById('root')!).render(<StrictMode><Web api={api} /></StrictMode>)

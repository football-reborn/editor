// The editor's entry: the styles and the app into #root.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import './styles/index.css'
import { App } from './app/App.tsx'

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)

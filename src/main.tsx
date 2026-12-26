// The editor's entry: the styles and the app into #root.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import './styles/index.css'
import { App } from './app/App.tsx'
import { finishSignIn } from './app/github-login.ts'
import { GITHUB_LOGIN } from './app/publisher.ts'

if (GITHUB_LOGIN) finishSignIn()
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)

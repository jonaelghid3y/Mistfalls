import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import './ui/styles.css'
import { WRAPPED_GLB } from './core/paths'
import { installBlobFetchShim } from './core/blobFetchShim'

if (WRAPPED_GLB) installBlobFetchShim()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

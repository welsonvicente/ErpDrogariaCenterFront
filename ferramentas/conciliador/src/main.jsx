import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import App from './App.jsx'
import { registerPwa } from './pwa.js'

// Dentro do PharmaMind (modo "embutido") não há service worker: o PharmaMind é o app, e um service worker
// aqui guardaria versões antigas do conciliador em cache.
if (import.meta.env.MODE !== 'embutido') registerPwa()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { initDisplayScale } from './utils/displayScale'

initDisplayScale();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Register PWA Service Worker for 100% offline support
if ('serviceWorker' in navigator && !window.location.host.startsWith('localhost:')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(new URL('./sw.js', window.location.href).href)
      .catch((err) => console.warn('PWA ServiceWorker registration failed:', err));
  });
}

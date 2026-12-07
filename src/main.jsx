import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { ToastProvider } from './components/Feedback.jsx'

// Force PWA update on all devices
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.ready.then(registration => {
    registration.onupdatefound = () => {
      const sw = registration.installing;
      if (sw) {
        sw.onstatechange = () => {
          if (sw.state === 'installed' && navigator.serviceWorker.controller) {
            window.location.reload();
          }
        };
      }
    };
  });
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ToastProvider>
      <App />
    </ToastProvider>
  </StrictMode>,
)

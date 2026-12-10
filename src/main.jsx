import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { ToastProvider } from './components/Feedback.jsx'
import { ThemeProvider, applyThemeToDocument, getInitialTheme } from './context/ThemeContext.jsx'
import { initPwaUpdater } from './utils/pwaUpdate.js'

applyThemeToDocument(getInitialTheme());
initPwaUpdater();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ThemeProvider>
      <ToastProvider>
        <App />
      </ToastProvider>
    </ThemeProvider>
  </StrictMode>,
)

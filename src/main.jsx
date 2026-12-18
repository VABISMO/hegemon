import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import { getTheme, applyTheme } from './ui/theme.js'
import './styles.css'

// apply the persisted theme BEFORE the first paint (no wrong-skin flash)
applyTheme(getTheme())

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
)

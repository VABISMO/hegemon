import { useState } from 'react'
import { getTheme, toggleTheme } from './theme.js'

/**
 * Theme switch (landing nav + in-game topbar): classic dark ↔ pixel.
 * The label shows the CURRENT theme; the title describes the switch.
 */
export default function ThemeToggle() {
  const [theme, setTheme] = useState(getTheme)
  const pixel = theme === 'pixel'
  return (
    <button
      className="btn"
      onClick={() => setTheme(toggleTheme())}
      aria-pressed={pixel}
      aria-label="Toggle the pixel theme"
      title={pixel ? 'Switch to the classic dark theme' : 'Switch to the pixel theme (Minecraft-inspired)'}
      style={{ fontSize: 9, letterSpacing: '0.08em', padding: '6px 10px' }}
    >
      {pixel ? 'PIXEL' : 'DARK'}
    </button>
  )
}

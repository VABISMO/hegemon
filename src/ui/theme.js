// ============================================================
// Theme switch (B-PIXEL): 'dark' (classic, default) ↔ 'pixel'
// (Minecraft-inspired). Pure DOM + localStorage — no React state
// needed beyond the button's own label; applied before first render
// so a saved theme never flashes the wrong skin.
// ============================================================

/** @returns {'dark'|'pixel'} the persisted theme (default 'dark') */
export function getTheme() {
  try {
    return localStorage.getItem('rr-theme') === 'pixel' ? 'pixel' : 'dark'
  } catch {
    return 'dark'
  }
}

/** Apply a theme to the document (drives every html[data-theme] rule). */
export function applyTheme(theme) {
  document.documentElement.dataset.theme = theme
}

/** Flip the theme, persist it, apply it. @returns {'dark'|'pixel'} the new theme */
export function toggleTheme() {
  const next = getTheme() === 'pixel' ? 'dark' : 'pixel'
  try {
    localStorage.setItem('rr-theme', next)
  } catch {
    /* private mode: the session still switches */
  }
  applyTheme(next)
  return next
}

// ============================================================
// Game mode fields (B8/B8a) — shared by the SP setup form and
// the MP create form:
//   • Conquest: configurable victory share slider (10–90%)
//   • Battle: reveals the side editor (auto-balanced around the
//     host's own country, which starts on side A)
// ============================================================
import { useEffect, useMemo, useState } from 'react'
import { Icon } from '../ui/Icons.jsx'
import { autoBalance } from '../game/sides.js'
import SideEditor from './SideEditor.jsx'

/** Balanced split where `home` is pinned to side A (the host's side). */
export function initialSides(countries, home) {
  const rest = countries.filter((c) => c.name !== home)
  const bal = autoBalance(rest)
  return { A: home ? [home, ...bal.A] : bal.A, B: bal.B }
}

export default function GameModeFields({ countries, homeCountry, mode, setMode, victoryShare, setVictoryShare, sides, setSides }) {
  const defaultSides = useMemo(
    () => (countries.length ? initialSides(countries, homeCountry) : null),
    [countries, homeCountry]
  )

  // entering battle mode (or an invalid split) → seed a balanced roster
  useEffect(() => {
    if (mode !== 'battle' || !defaultSides) return
    const covered = sides && sides.A?.length && sides.B?.length
    if (!covered) setSides(defaultSides)
  }, [mode, defaultSides, sides, setSides])

  return (
    <div className="mode-fields">
      <div className="form-field">
        <label>Game mode</label>
        <div className="mode-pick">
          <button
            type="button"
            className={`mode-pick__opt ${mode === 'conquest' ? 'is-on' : ''}`}
            onClick={() => setMode('conquest')}
          >
            <Icon name="trophy" size={16} />
            <b>Conquest</b>
            <small>Control your victory share of the world</small>
          </button>
          <button
            type="button"
            className={`mode-pick__opt mode-pick__opt--battle ${mode === 'battle' ? 'is-on' : ''}`}
            onClick={() => setMode('battle')}
          >
            <Icon name="sword" size={16} />
            <b>Battle</b>
            <small>Two sides — wipe the other out</small>
          </button>
        </div>
      </div>

      {mode === 'conquest' ? (
        <div className="form-field">
          <label htmlFor="victory-share">
            Victory at <b className="num info">{Math.round(victoryShare * 100)}%</b> of all territories
          </label>
          <input
            id="victory-share"
            type="range"
            min="10"
            max="90"
            step="5"
            value={Math.round(victoryShare * 100)}
            onChange={(e) => setVictoryShare(Number(e.target.value) / 100)}
            className="slider"
          />
          <div className="form-hint">
            {Math.round(victoryShare * 100) <= 30
              ? 'Short, aggressive games — a handful of conquests can end it.'
              : Math.round(victoryShare * 100) >= 70
                ? 'Total wars — only a hegemon can win this one.'
                : 'Classic pace: half the world under your flag wins.'}
          </div>
        </div>
      ) : (
        <div className="form-field">
          <label>
            Sides — every country assigned once (click a chip to move it)
          </label>
          {sides && sides.A?.length > 0 && sides.B?.length > 0 ? (
            <SideEditor countries={countries} sides={sides} onChange={setSides} defaultSides={defaultSides} />
          ) : (
            <div className="small muted">Preparing a balanced split…</div>
          )}
        </div>
      )}
    </div>
  )
}

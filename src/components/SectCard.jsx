// ============================================================
// Sect card (B2) — the shared detail block under every faction
// picker (SP setup, MP create, MP join): real-world blurb, type
// chip, footprint size and the exact bonus it grants. Renders
// nothing while no faction is selected (default = none).
// ============================================================
import { FACTION_TYPES } from '../data/factions.js'
import { factionFor, bonusFor, operatesIn } from '../game/sects.js'
import { Icon } from '../ui/Icons.jsx'

/**
 * @param {{sect: string, country?: string}} props picker value + currently picked country
 * @returns {null | JSX.Element} the detail card, or nothing without a faction
 */
export default function SectCard({ sect, country }) {
  const f = factionFor(sect)
  if (!f) return null
  const bonus = bonusFor(f.key)
  const matches = country ? operatesIn(f.key, country) : null
  const meta = FACTION_TYPES[f.type]
  return (
    <div className="sect-card" style={{ ['--sect-color']: f.color }}>
      <div className="sect-card__head">
        <span className="sect-dot" aria-hidden="true" />
        <b>{f.name}</b>
        <span className="chip" style={{ marginLeft: 'auto' }}>
          <Icon name={meta.icon} size={12} /> {meta.name}
        </span>
      </div>
      <div className="sect-card__blurb">{f.blurb}</div>
      <div className="sect-card__foot">
        <span className="chip chip--ok">{bonus.label}</span>
        <span className="chip">Operates in {f.territories.length} countries</span>
        {matches !== null && (
          <span className={`chip ${matches ? 'chip--ok' : ''}`}>
            {matches ? `${country}: bonus active here` : `${country}: outside this network`}
          </span>
        )}
      </div>
    </div>
  )
}

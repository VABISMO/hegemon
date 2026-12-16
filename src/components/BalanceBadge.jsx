// ============================================================
// Balance badge (B1) — the fair-play notice on every country
// picker: renders nothing for ordinary nations, an amber ⚖ card
// when the pick is a top-ranked super-power (reduced starting
// garrisons). Shared by the SP setup dossier, the MP create form
// and the multiplayer join screen so the rule reads the same
// everywhere.
// ============================================================
import { useMemo } from 'react'
import { handicapFor } from '../game/balance.js'

/**
 * @param {{country: string, rows: object[]}} props country picker value + dataset
 * @returns {null | JSX.Element} the notice, or nothing for normal picks
 */
export default function BalanceBadge({ country, rows }) {
  const h = useMemo(
    () => (country && Array.isArray(rows) && rows.length ? handicapFor(country, rows) : null),
    [country, rows]
  )
  if (!h) return null
  return (
    <div
      className="balance-badge"
      role="status"
      title="Super-power seats are compensated so commanding a giant never beats commanding a small nation for free. Applied automatically when the game starts."
    >
      <span className="balance-badge__mark" aria-hidden="true">
        ⚖
      </span>
      <div className="balance-badge__body">
        <b>BALANCE · {h.label.toUpperCase()}</b>
        <span>
          Starting garrisons −{h.pct}% (×{h.factor}) — the fair-play handicap for rank #{h.rank} of the world. You get
          fewer units at start; everything else stays real.
        </span>
      </div>
    </div>
  )
}

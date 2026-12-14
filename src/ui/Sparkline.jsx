import { fmt } from './bits.jsx'

/**
 * Tiny hand-drawn SVG trend line — no chart library.
 * @param {object} props
 * @param {Array<[number, number]>} props.data [[year, value], …] ascending
 * @param {string} props.color stroke colour
 * @param {number} props.width
 * @param {number} props.height
 * @param {boolean} props.showValue print the latest value at the end
 */
export function Sparkline({ data, color = '#38bdf8', width = 132, height = 36, showValue = true }) {
  if (!Array.isArray(data) || data.length < 2) return null

  const vals = data.map((d) => d[1])
  let min = Math.min(...vals)
  let max = Math.max(...vals)
  if (min === max) {
    min -= 1
    max += 1
  }
  const n = data.length
  const px = (i) => 3 + (i * (width - (showValue ? 34 : 8))) / (n - 1)
  const py = (v) => height - 7 - ((v - min) / (max - min)) * (height - 14)
  const points = data.map((d, i) => `${px(i).toFixed(1)},${py(d[1]).toFixed(1)}`).join(' ')
  const last = data[n - 1]
  const up = vals[n - 1] >= vals[0]
  const endColor = up ? '#3dd68c' : '#ff6369'

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`trend ${data[0][0]}–${last[0]}`}
    >
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={px(n - 1)} cy={py(last[1])} r="2.8" fill={endColor} />
      {showValue && (
        <text
          x={width - 2}
          y={py(last[1]) - 6}
          textAnchor="end"
          fontSize="11"
          fontFamily="JetBrains Mono, monospace"
          fill="#e8eefb"
        >
          {fmt(last[1])}
        </text>
      )}
    </svg>
  )
}

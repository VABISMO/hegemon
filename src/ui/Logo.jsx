// HEGEMON logo — globe + targeting reticle, pure SVG.
export function Logo({ size = 38, idPrefix = 'lg' }) {
  const gid = `${idPrefix}-globe`
  const sid = `${idPrefix}-scope`
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-label="Hegemon logo" role="img">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6ee7ff" />
          <stop offset="1" stopColor="#2f7fe8" />
        </linearGradient>
        <linearGradient id={sid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffc35c" />
          <stop offset="1" stopColor="#f5a524" />
        </linearGradient>
      </defs>

      {/* soft halo */}
      <circle cx="32" cy="32" r="27" fill="rgba(56,189,248,0.08)" />

      {/* globe */}
      <circle cx="32" cy="32" r="19" fill="none" stroke={`url(#${gid})`} strokeWidth="2.6" />
      <ellipse cx="32" cy="32" rx="8.6" ry="19" fill="none" stroke={`url(#${gid})`} strokeWidth="1.5" opacity="0.85" />
      <path d="M14.6 24.5h34.8M14.6 39.5h34.8M13 32h38" stroke={`url(#${gid})`} strokeWidth="1.5" opacity="0.85" />

      {/* reticle ticks */}
      <g stroke={`url(#${sid})`} strokeWidth="3.2" strokeLinecap="round">
        <path d="M32 3.5v7.5" />
        <path d="M32 53v7.5" />
        <path d="M3.5 32H11" />
        <path d="M53 32h7.5" />
      </g>

      {/* center pip */}
      <circle cx="32" cy="32" r="3.1" fill={`url(#${sid})`} />
      <circle cx="32" cy="32" r="6.4" fill="none" stroke={`url(#${sid})`} strokeWidth="1.2" opacity="0.6" strokeDasharray="2.6 3.4" />
    </svg>
  )
}

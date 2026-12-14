// ============================================================
// SVG icon set — every icon is a hand-drawn 24×24 path so the
// whole app uses one consistent visual language (no emoji as UI).
// ============================================================
export function Icon({ name, size = 16, className = '', strokeWidth = 1.8, ...rest }) {
  const p = ICONS[name] || ICONS.dot
  return (
    <svg
      className={`icon ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {p}
    </svg>
  )
}

const ICONS = {
  // ---------- resources ----------
  oil: (
    <>
      <rect x="7" y="3" width="10" height="18" rx="2" />
      <path d="M7 8h10M7 16h10" />
      <path d="M12 10.5c1.6 1.6 2.5 2.7 2.5 3.9a2.5 2.5 0 1 1-5 0c0-1.2.9-2.3 2.5-3.9z" fill="currentColor" stroke="none" />
    </>
  ),
  gas: (
    <>
      <path d="M12 3c1 3 4 4.5 4 8a4 4 0 0 1-8 0c0-1.6.8-2.8 1.7-3.8.3 1 .9 1.6 1.6 1.9C11.5 7.5 12 5.5 12 3z" />
      <path d="M7.5 14.5c-1 .8-1.5 1.9-1.5 3a6 6 0 0 0 12 0c0-1.4-.5-2.6-1.3-3.7" />
    </>
  ),
  cereal: (
    <>
      <path d="M12 21V8" />
      <path d="M12 8c-2.2 0-3.5-1.3-3.5-3.5C10.7 4.5 12 5.8 12 8z" />
      <path d="M12 8c2.2 0 3.5-1.3 3.5-3.5C13.3 4.5 12 5.8 12 8z" />
      <path d="M12 13c-2.2 0-3.5-1.3-3.5-3.5C10.7 9.5 12 10.8 12 13z" />
      <path d="M12 13c2.2 0 3.5-1.3 3.5-3.5C13.3 9.5 12 10.8 12 13z" />
      <path d="M12 18c-2.2 0-3.5-1.3-3.5-3.5C10.7 14.5 12 15.8 12 18z" />
      <path d="M12 18c2.2 0 3.5-1.3 3.5-3.5C13.3 14.5 12 15.8 12 18z" />
    </>
  ),
  livestock: (
    <>
      <path d="M4 9c0-2 1-3.5 2.5-4 .8 1.2 2 1.8 3.5 1.8h4c1.5 0 2.7-.6 3.5-1.8C19 5.5 20 7 20 9v3c0 1.5-1 2.5-2.5 2.5H16v3a2 2 0 0 1-2 2h-1v-3h-2v3H10a2 2 0 0 1-2-2v-3H6.5C5 14.5 4 13.5 4 12V9z" />
      <path d="M9 8.5h.01M15 8.5h.01" />
    </>
  ),
  fish: (
    <>
      <path d="M3 12c2.5-3.5 5.5-5 9-5 3 0 5.5 1.4 7.5 4.2-.6 1-1.4 1.9-2.4 2.6L21 16c-2 2-4.4 3-7.2 3-3.4 0-6.3-1.5-8.8-4.5L3 12z" />
      <path d="M14.5 10.5h.01" />
      <path d="M6.5 12.8c.8 0 1.4.6 1.4 1.4" />
    </>
  ),
  water: (
    <>
      <path d="M12 3.5c3.6 4.2 6 7.4 6 10.5a6 6 0 1 1-12 0c0-3.1 2.4-6.3 6-10.5z" />
      <path d="M9 14.5c.4 1.4 1.5 2.3 3 2.5" />
    </>
  ),
  steel: (
    <>
      <path d="M3.5 17.5h17l-2-4h-13l-2 4z" />
      <path d="M6.5 13.5l1.5-4h8l1.5 4" />
      <path d="M9 9.5V6h6v3.5" />
      <path d="M3.5 17.5v2h17v-2" />
    </>
  ),
  minerals: (
    <>
      <path d="M4 20l4.5-11L13 6l5 4-1 6-6 3-7 1z" />
      <path d="M8.5 9L13 6l5 4" />
      <path d="M13 6l1-3" />
      <path d="M14 3l4 1.5-1.5 3" />
    </>
  ),
  labor: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3.5 19c.6-3 2.8-4.5 5.5-4.5s4.9 1.5 5.5 4.5" />
      <circle cx="17" cy="9.5" r="2.2" />
      <path d="M15.5 14.6c2.6-.6 4.6.7 5.2 3.4" />
    </>
  ),
  credits: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 6.5v11M14.8 9.2c-.6-.9-1.7-1.4-3-1.4-1.7 0-2.9.9-2.9 2.2 0 3 6 1.6 6 4.6 0 1.4-1.3 2.3-3.1 2.3-1.4 0-2.6-.6-3.2-1.6" />
    </>
  ),

  // ---------- units ----------
  inf: (
    <>
      <path d="M6.5 15.5c0-4 2.4-7 5.5-7s5.5 3 5.5 7" />
      <path d="M4.5 15.5h15v2.5h-15z" />
      <path d="M9.5 9.2c.5-1.4 1.4-2.2 2.5-2.2s2 .8 2.5 2.2" />
      <path d="M8 21c1.2-1.2 2.5-1.8 4-1.8s2.8.6 4 1.8" />
    </>
  ),
  art: (
    <>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 3v3.8M12 17.2V21M3 12h3.8M17.2 12H21" />
      <path d="M5.6 5.6l2.7 2.7M15.7 15.7l2.7 2.7M18.4 5.6l-2.7 2.7M8.3 15.7l-2.7 2.7" />
    </>
  ),
  tank: (
    <>
      <path d="M3.5 15.5h13l2.5-3h-4l-2-2.5H8L6 12.5H3.5z" />
      <path d="M6 15.5v2.5h12v-2.5" />
      <circle cx="8" cy="18.5" r="1.6" />
      <circle cx="14" cy="18.5" r="1.6" />
      <path d="M12.5 10V7.5H19" />
      <path d="M10 12.5h6" />
    </>
  ),
  air: (
    <>
      <path d="M12 3.5c.9 0 1.6.7 1.6 1.6v3.6l6.4 3.6v1.9l-6.4-1.9v3.7l2.2 1.6v1.5L12 18.4l-3.8 1.2v-1.5l2.2-1.6v-3.7L4 14.2v-1.9l6.4-3.6V5.1c0-.9.7-1.6 1.6-1.6z" />
    </>
  ),

  ship: (
    <>
      <path d="M3.5 13.5h17l-1.7 5.6a2.6 2.6 0 0 1-2.5 1.9H7.7a2.6 2.6 0 0 1-2.5-1.9L3.5 13.5z" />
      <path d="M12 13.5V5" />
      <path d="M12 5l4.8 3.6H7.2L12 5z" />
    </>
  ),
  bolt: <path d="M13 2L4.5 13.5H11L9.5 22 19 10H12.5L13 2z" />,
  // ---------- UI ----------
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="3.2" />
    </>
  ),
  pause: <><rect x="7" y="5" width="3.5" height="14" rx="1" /><rect x="13.5" y="5" width="3.5" height="14" rx="1" /></>,
  play: <path d="M8 5.5v13l11-6.5z" />,
  ff: <><path d="M4 6.5v11l6-5.5z" /><path d="M12 6.5v11l6-5.5z" /><path d="M19.5 6.5v11" /></>,
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  sword: (
    <>
      <path d="M4.5 19.5l6-6" />
      <path d="M13 4.5h6.5V11L11 20l-4-4 6-6z" />
      <path d="M8 16l-3.5 1 1-3.5" />
    </>
  ),
  shield: <path d="M12 3.5l7 2.5v5c0 4.4-3 7.6-7 9.5-4-1.9-7-5.1-7-9.5V6l7-2.5z" />,
  move: (
    <>
      <path d="M12 4v16M4 12h16" />
      <path d="M12 4l-2.5 2.5M12 4l2.5 2.5M12 20l-2.5-2.5M12 20l2.5-2.5M4 12l2.5-2.5M4 12l2.5 2.5M20 12l-2.5-2.5M20 12l-2.5 2.5" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="1" fill="currentColor" />
    </>
  ),
  flag: (
    <>
      <path d="M6 21V4" />
      <path d="M6 4.5h11l-2.5 4 2.5 4H6z" />
    </>
  ),
  gear: (
    <>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 2.8l1.2 2.4 2.6-.5 .4 2.6 2.4 1.2-1.4 2.2 1.4 2.2-2.4 1.2-.4 2.6-2.6-.5L12 21.2l-1.2-2.4-2.6.5-.4-2.6-2.4-1.2 1.4-2.2-1.4-2.2 2.4-1.2.4-2.6 2.6.5L12 2.8z" />
    </>
  ),
  book: (
    <>
      <path d="M4 5.5c2.7-.8 5.3-.8 8 .5v13c-2.7-1.3-5.3-1.3-8-.5v-13z" />
      <path d="M20 5.5c-2.7-.8-5.3-.8-8 .5v13c2.7-1.3 5.3-1.3 8-.5v-13z" />
    </>
  ),
  chart: (
    <>
      <path d="M4 20V4" />
      <path d="M4 20h16" />
      <path d="M7.5 16.5v-4M11.5 16.5V9M15.5 16.5v-6M19 16.5V6" />
    </>
  ),
  list: (
    <>
      <path d="M8.5 6.5h11M8.5 12h11M8.5 17.5h11" />
      <circle cx="4.5" cy="6.5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="4.5" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="4.5" cy="17.5" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  x: <path d="M6 6l12 12M18 6L6 18" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  chevronL: <path d="M14.5 5.5L8 12l6.5 6.5" />,
  chevronR: <path d="M9.5 5.5L16 12l-6.5 6.5" />,
  chevronD: <path d="M5.5 9.5L12 16l6.5-6.5" />,
  zoomIn: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M15.5 15.5L21 21" />
      <path d="M10.5 7.5v6M7.5 10.5h6" />
    </>
  ),
  zoomOut: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M15.5 15.5L21 21" />
      <path d="M7.5 10.5h6" />
    </>
  ),
  reset: (
    <>
      <path d="M4 10a8 8 0 1 1 2 6" />
      <path d="M4 4.5V10h5.5" />
    </>
  ),
  warn: (
    <>
      <path d="M12 4l8.5 15h-17L12 4z" />
      <path d="M12 9.5v4.5M12 17h.01" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5.5M12 7.8h.01" />
    </>
  ),
  db: (
    <>
      <ellipse cx="12" cy="6" rx="7.5" ry="3" />
      <path d="M4.5 6v12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6" />
      <path d="M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 11a8 8 0 1 0-.7 4.5" />
      <path d="M20 4.5V11h-6" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8.5" r="3.2" />
      <path d="M3.5 19.5c.7-3.2 2.9-5 5.5-5s4.8 1.8 5.5 5" />
      <path d="M15.5 6.6a3.2 3.2 0 0 1 0 5.8" />
      <path d="M17 14.8c1.9.7 3.2 2.3 3.6 4.7" />
    </>
  ),
  link: (
    <>
      <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
      <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17" />
      <path d="M12 3.5c2.4 2.3 3.7 5.2 3.7 8.5S14.4 18.2 12 20.5c-2.4-2.3-3.7-5.2-3.7-8.5S9.6 5.8 12 3.5z" />
    </>
  ),
  trophy: (
    <>
      <path d="M7 4.5h10v4.5a5 5 0 0 1-10 0V4.5z" />
      <path d="M7 6H4.5a3 3 0 0 0 3 3.5M17 6h2.5a3 3 0 0 1-3 3.5" />
      <path d="M12 14v3M8.5 20.5h7l-.7-2H9.2l-.7 2z" />
    </>
  ),
  skull: (
    <>
      <path d="M6 12a6 6 0 1 1 12 0c0 2.3-1.2 3.7-2.5 4.5V19h-7v-2.5C7.2 15.7 6 14.3 6 12z" />
      <circle cx="9.7" cy="12.3" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="14.3" cy="12.3" r="1.4" fill="currentColor" stroke="none" />
      <path d="M11 15.2h2" />
    </>
  ),
  fort: (
    <>
      <path d="M4 20V9l2.2-2V4h2.6v2.5h2.9V4h2.6v3L16.5 9v11" />
      <path d="M4 20h16" />
      <path d="M10 20v-4.5a2 2 0 0 1 4 0V20" />
      <path d="M4 12.5h16" />
    </>
  ),
  factory: (
    <>
      <path d="M4 20V10l5 3V10l5 3V7l6 3v10z" />
      <path d="M4 20h17" />
      <path d="M7.5 16.5h2M13 16.5h2" />
    </>
  ),
  cart: (
    <>
      <path d="M3.5 5h2.2l2.3 10h9.3l2-7H7" />
      <circle cx="9.5" cy="18.5" r="1.6" />
      <circle cx="16" cy="18.5" r="1.6" />
    </>
  ),
  dot: <circle cx="12" cy="12" r="3" fill="currentColor" stroke="none" />,
  arrowR: <path d="M4.5 12h14M13 6.5l5.5 5.5L13 17.5" />,
  pauseRing: (
    <>
      <circle cx="12" cy="12" r="8.5" strokeDasharray="3 3" />
      <path d="M10 9.5v5M14 9.5v5" />
    </>
  ),
  sound: (
    <>
      <path d="M4 10v4h3l4 3.5v-11L7 10H4z" />
      <path d="M15 9.5a3.5 3.5 0 0 1 0 5M17.5 7a7 7 0 0 1 0 10" />
    </>
  ),
}

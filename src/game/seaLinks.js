// Sea crossings added on top of land borders (topojson.neighbors)
// so that islands and opposite coasts stay connected, Risk-style.
// Exact names as they appear in world-atlas countries-110m.
export const SEA_LINKS = [
  // --- Americas ---
  ['Bahamas', 'United States of America'],
  ['Bahamas', 'Cuba'],
  ['Cuba', 'Jamaica'],
  ['Jamaica', 'Haiti'],
  ['Haiti', 'Cuba'],
  ['Puerto Rico', 'Dominican Rep.'],
  ['Trinidad and Tobago', 'Venezuela'],
  ['Falkland Is.', 'Argentina'],
  ['Greenland', 'Canada'],
  ['Greenland', 'Iceland'],
  ['Panama', 'Colombia'], // Darién gap is jungle: treated as maritime hop (kept only if missing land border)
  // --- Europe / North Atlantic ---
  ['Iceland', 'United Kingdom'],
  ['Iceland', 'Norway'],
  ['United Kingdom', 'France'],
  ['United Kingdom', 'Norway'],
  ['United Kingdom', 'Netherlands'],
  ['Ireland', 'France'],
  ['Denmark', 'Norway'],
  ['Sweden', 'Finland'],
  // --- Europe / Africa ---
  ['Morocco', 'Spain'],
  ['Madagascar', 'Mozambique'],
  // --- Middle East / Mediterranean ---
  ['Cyprus', 'Turkey'],
  ['Cyprus', 'Greece'],
  ['Israel', 'Cyprus'],
  // --- Asia ---
  ['Sri Lanka', 'India'],
  ['Japan', 'South Korea'],
  ['Japan', 'Russia'],
  ['Japan', 'North Korea'],
  ['Taiwan', 'China'],
  ['Taiwan', 'Philippines'],
  ['Philippines', 'Malaysia'],
  ['Indonesia', 'Philippines'],
  ['Brunei', 'Philippines'],
  // --- Oceania ---
  ['Indonesia', 'Australia'],
  ['Papua New Guinea', 'Australia'],
  ['Australia', 'New Zealand'],
  ['Australia', 'Fiji'],
  ['Fiji', 'Vanuatu'],
  ['Vanuatu', 'New Caledonia'],
  ['Vanuatu', 'Solomon Is.'],
  ['Solomon Is.', 'Papua New Guinea'],
  ['New Zealand', 'Fiji'],
]

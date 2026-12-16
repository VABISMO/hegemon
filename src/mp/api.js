// Multiplayer API client. Same contract as auth/api.js: JSON bodies,
// CSRF header on mutations, session cookie via same-origin.
const HEADERS = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'hegemon',
}

async function request(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: method === 'GET' ? undefined : HEADERS,
    credentials: 'same-origin',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`)
  return json
}

/** Public lobby listing (metadata only). @returns {Promise<{games: object[]}>} */
export function mpListGames() {
  return request('/api/games')
}

/**
 * Join-screen info for one game.
 * @param {string} token invite token
 * @returns {Promise<object>} name, players, taken countries, own seat (or null)
 */
export function mpGameMeta(token) {
  return request(`/api/games/${encodeURIComponent(token)}`)
}

/**
 * Create a game; the response doubles as the first state.
 * @param {{name: string, isPublic: boolean, difficulty: string, country: string}} opts
 * @returns {Promise<{token: string, playerId: number, state: object, rev: number}>}
 */
export function mpCreateGame(opts) {
  return request('/api/games', { method: 'POST', body: opts })
}

/**
 * Take an unused country (idempotent: an existing seat is returned as-is).
 * @param {string} token
 * @param {string} country
 * @param {string} [sect] faction key chosen at the join screen ('' = none)
 * @returns {Promise<{playerId: number, state: object, rev: number}>}
 */
export function mpJoinGame(token, country, sect = '') {
  return request(`/api/games/${encodeURIComponent(token)}/join`, { method: 'POST', body: { country, sect } })
}

/**
 * Poll the state; `{rev}` only when nothing changed since `rev`.
 * @param {string} token
 * @param {number} rev last revision the client has
 * @returns {Promise<{rev: number, state?: object}>}
 */
export function mpGameState(token, rev) {
  return request(`/api/games/${encodeURIComponent(token)}/state?rev=${Number(rev) || 0}`)
}

/**
 * Send one whitelisted action as the signed-in player.
 * @param {string} token
 * @param {{type: string}} action
 * @returns {Promise<{rev: number, state: object}>}
 */
export function mpAct(token, action) {
  return request(`/api/games/${encodeURIComponent(token)}/actions`, { method: 'POST', body: { action } })
}

/** Absolute invite URL for a game token. @param {string} token */
export function inviteUrl(token) {
  return `${window.location.origin}/g/${token}`
}

/**
 * Read chat messages after `since` (empty = last50 for history).
 * @param {string} token
 * @param {string} since last message id the client holds
 * @returns {Promise<{messages: object[], typing: string[], last: string}>}
 */
export function mpChat(token, since) {
  return request(`/api/games/${encodeURIComponent(token)}/chat?since=${encodeURIComponent(since || '')}`)
}

/**
 * Send one chat message (1–200 chars, enforced server-side).
 * @param {string} token
 * @param {string} text
 * @returns {Promise<{chat: object[]}>} the room's last100 messages
 */
export function mpChatSend(token, text) {
  return request(`/api/games/${encodeURIComponent(token)}/chat`, { method: 'POST', body: { text } })
}

/**
 * Toggle the "typing…" indicator.
 * @param {string} token
 * @param {boolean} on
 */
export function mpTyping(token, on) {
  return request(`/api/games/${encodeURIComponent(token)}/chat/typing`, { method: 'POST', body: { on } })
}

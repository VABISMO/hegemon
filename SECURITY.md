# HEGEMON — Security Audit

Scope: the web app (`src/`), API server (`server/`), test scripts and the
production deployment. Last full pass:2026-12-16. TLS is **not** deployed
yet — the demo runs on plain HTTP by explicit decision (see Accepted risks).

## Threat model (demo stage)

Single public server, accounts with email/password, multiplayer games where
players must not be able to act as, read, or disrupt each other beyond the
game's rules. The site is a hobby game — no payments, no PII beyond email.

## Findings & status

| # | Area | Finding | Status |
|---|------|---------|--------|
|1| Dependencies | `npm audit` (runtime + dev): **0 vulnerabilities**; Python CLI deps are display/http only | ✅ clean |
|2| XSS | No `dangerouslySetInnerHTML`/`innerHTML`/`eval` anywhere; all rendering through React escaping; player names restricted by `SAFE_NAME_RE` server-side | ✅ clean |
|3| Path traversal | `serveStatic` resolves strictly inside `DIST` using `DIST + path.sep` (blocks sibling-prefix tricks) | ✅ fixed |
|4| CSRF | SameSite=Strict session cookie **plus** `Origin` check **plus** custom `X-Requested-With: hegemon` header on every mutation (auth, games, sync) | ✅ enforced |
|5| Auth timing | Login runs a **derived** dummy scrypt (from `SALT_ROUNDS`, same format as real hashes) for unknown emails — no user enumeration by timing or by response shape | ✅ hardened |
|6| Rate limits | Auth: per IP+identifier rolling window with **stale-key pruning** (no global reset). Actions:90/min/player. State polls:150/10s/player | ✅ enforced |
|7| IDOR / authorization | Game state & actions require a **seat** in the room (`stateFor`/`act` →403); every action re-validates **territory ownership** in the engine; join is idempotent (cannot steal a seat); invite token =12-char base64url (~72 bits) capability | ✅ enforced |
|8| Payload limits | JSON bodies capped at64KB (connection destroyed on overflow); missile/move payloads validated field-by-field (`actions.js` whitelist) | ✅ enforced |
|9| State pollution | `setAutoPause` accepts only known boolean flags (no arbitrary key injection); `clone()` deep-copies mutable structures (no shared-array mutation) | ✅ fixed |
|10| Error leaks | Production500s return a generic message; full error goes to the server log only | ✅ fixed |
|11| Secrets in repo | Sweep for tokens/keys/personal paths across all shipped files: clean; `.gitignore` covers `.data/`, `server/db/` (password hashes), logs, `dist/` | ✅ clean |
|12| Cookies | Session: `HttpOnly; SameSite=Strict` (+`Secure` when served over HTTPS); token stored server-side only as SHA-256 | ✅ |
|13| File permissions (server) | `server/db/*` = `600`, dir = `700`, logs `600` (shared host, other users exist) | ✅ applied |
|14| Headers | JSON responses: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store` | ✅ |
|15| DoS surface | Server-side tick loop bounded by room count; engine battle loops bounded (proven terminating in tests); no unbounded user-controlled loops | ✅ |

## Accepted risks (documented, demo stage)

- **No TLS** — plain HTTP on `51.77.18.111:4173` by decision; session cookies
  are not `Secure` until a certificate/domain exists. Do not reuse passwords
  across sites while this stands.
- **No CSP yet** — React-escaped rendering keeps XSS out, but a Content-Security-Policy
  is a recommended follow-up once inline-style usage is reviewed.
- **Availability** — a public game server can be flooded by legitimate-looking
  traffic; per-actor rate limits exist, upstream protection (fail2ban/nginx)
  belongs to the host operator.
- **Game balance as security** — players can destroy each other's in-game
  assets by design; that is gameplay, not a vulnerability.

## Verification

- Automated: `npm test` (incl. `action-tests` ownership/whitelist checks),
  `multiplayer-tests` (403/400/429 paths: no seat, malformed actions,
  CSRF-less POSTs, floods) — all green in CI.
- Manual: login timing (known vs unknown account), cookie flags via devtools,
  path-traversal probes (`/api/../`, encoded), cross-origin POST attempt.

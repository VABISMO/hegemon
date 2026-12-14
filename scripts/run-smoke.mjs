// Bundles scripts/smoke.js with esbuild (handles JSON imports) and runs it.
import esbuild from 'esbuild'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const out = path.join(here, '.smoke.out.mjs')

await esbuild.build({
  entryPoints: [path.join(here, 'smoke.js')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: out,
  logLevel: 'silent',
})

const res = spawnSync(process.execPath, [out], { stdio: 'inherit' })
process.exit(res.status ?? 1)

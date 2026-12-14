# Sourced by local commands. Only the app origin can be overridden.
export FIXTURE_SITE_URL
FIXTURE_SITE_URL=$(node --input-type=module - "$runtime/fixture/site-url" <<'JS'
import { readFileSync } from 'node:fs'
let saved = ''
try { saved = readFileSync(process.argv[2], 'utf8').trim() }
catch (error) { if (error.code !== 'ENOENT') throw error }
const origin = new URL(process.env.CHARACTER_ARC_PREVIEW_URL || saved || 'http://127.0.0.1:3000')
const loopback = origin.protocol === 'http:' && origin.host === '127.0.0.1:3000'
const preview = origin.protocol === 'https:' && !origin.port &&
  /^[a-z0-9-]+--3000--preview\.chatgpt\.site$/.test(origin.hostname)
if ((!loopback && !preview) || origin.username || origin.password ||
    origin.pathname !== '/' || origin.search || origin.hash) {
  throw new Error('Supply the port 3000 Codex HTTP Preview origin or leave CHARACTER_ARC_PREVIEW_URL unset.')
}
console.log(origin.origin)
JS
)

#!/usr/bin/env node
// Captures the fallback plates: one still of the live scene per stop, in landscape and portrait. HomeMovement
// crossfades them over the poster when WebGL is missing or fails (public/plates/<id>.jpg, <id>-portrait.jpg).
//
//   npm run docs:build && npm run plates
//   node scripts/capture-plates.mjs [--dist <dir> | --url <base>] [--out <dir>] [--wait 4000] [--only id,id]
//
// It serves the built site (or uses --url), opens /?plates#<id> for every stop in its own headless Chrome on the
// real GPU, waits, and writes JPEG q80 through CDP at 1600×929 and 780×1560 (390×780 CSS px at 2x). ?plates hides the track and the HUD,
// and loading on a hash skips the intro. Check the result with mvbuild's probe.mjs --nogl afterwards.
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const flag = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d }
const DIST = resolve(flag('--dist', join(ROOT, '.vitepress/dist')))
const OUT = resolve(flag('--out', join(ROOT, 'public/plates')))
const WAIT = +flag('--wait', 4000)
const ONLY = flag('--only', '')
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
// The portrait plate stands in on phones, so it is taken at a phone's CSS width (390, at 2x for a 780 x 1560 file): the
// scene then frames it as it does on a phone (fov 40, the subject in the top of the frame above the sheets).
const SIZES = [
  { suffix: '', width: 1600, height: 929, dpr: 1 },
  { suffix: '-portrait', width: 390, height: 780, dpr: 2 },
]

const sleep = ms => new Promise(r => setTimeout(r, ms))

// stop ids, straight from the one source (data.js has no imports, so it loads as a data: module)
const data = await import('data:text/javascript;base64,' + Buffer.from(readFileSync(join(ROOT, '.vitepress/theme/movement/data.js'))).toString('base64'))
let ids = data.STOPS.map(s => s.id)
if (ONLY) ids = ids.filter(id => ONLY.split(',').includes(id))

// ---- the built site, served locally unless --url is given ---------------------------------------------------------

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.txt': 'text/plain' }
let server = null
let BASE = flag('--url', '')
if (!BASE) {
  if (!existsSync(join(DIST, 'index.html'))) {
    console.error(`capture-plates: no build at ${DIST} (run npm run docs:build first, or pass --dist or --url)`)
    process.exit(1)
  }
  server = createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    if (p.endsWith('/')) p += 'index.html'
    const file = normalize(join(DIST, p))
    if (!file.startsWith(DIST + sep) || !existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404); res.end('not found'); return }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' })
    res.end(readFileSync(file))
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  BASE = `http://127.0.0.1:${server.address().port}`
}
BASE = BASE.replace(/\/$/, '')

// ---- an isolated headless Chrome, like probe.mjs ------------------------------------------------------------------

const prof = mkdtempSync(join(tmpdir(), 'probe-plates-'))
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${prof}`, '--no-first-run', '--no-default-browser-check',
  '--ignore-gpu-blocklist', '--window-size=1600,929', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' })
// if this process dies for any reason, the Chrome it launched goes too
spawn('sh', ['-c', `while kill -0 ${process.pid} 2>/dev/null; do sleep 2; done; kill -9 ${chrome.pid} 2>/dev/null; rm -rf '${prof}'`], { detached: true, stdio: 'ignore' }).unref()
setTimeout(() => { console.log('capture-plates: hard timeout (20 min)'); finish(1) }, 20 * 60 * 1000).unref()

let ws = null
let seq = 0
const pend = new Map()
const waiters = []
const send = (method, params = {}) => new Promise(r => { const i = ++seq; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
const once = (method, ms) => new Promise(r => {
  const w = { method, r }
  waiters.push(w)
  setTimeout(() => { const k = waiters.indexOf(w); if (k >= 0) { waiters.splice(k, 1); r(null) } }, ms)
})

let done = false
async function finish(code) {
  if (done) return
  done = true
  try { ws && ws.close() } catch (_) {}
  try { chrome.kill('SIGKILL') } catch (_) {}
  if (server) server.close()
  await sleep(300)
  try { rmSync(prof, { recursive: true, force: true }) } catch (_) {}
  process.exit(code)
}

async function main() {
  let tgt = null
  for (let k = 0; k < 80 && !tgt; k++) {
    try {
      const port = +readFileSync(join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]
      tgt = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page')
    } catch (_) {}
    if (!tgt) await sleep(250)
  }
  if (!tgt) throw new Error('chrome did not start')
  ws = new WebSocket(tgt.webSocketDebuggerUrl)
  await new Promise(r => ws.addEventListener('open', r))
  const issues = []
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data)
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result || m); pend.delete(m.id); return }
    const k = waiters.findIndex(w => w.method === m.method)
    if (k >= 0) waiters.splice(k, 1)[0].r(m.params)
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') issues.push('[console.error] ' + m.params.args.map(a => a.value ?? a.description ?? a.type).join(' ').slice(0, 300))
    if (m.method === 'Runtime.exceptionThrown') issues.push('[exception] ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 300))
  })
  await send('Runtime.enable')
  await send('Page.enable')
  mkdirSync(OUT, { recursive: true })
  let bytes = 0
  for (const size of SIZES) {
    await send('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: size.dpr || 1, mobile: size.width < 600 })
    for (const id of ids) {
      // a fresh document per stop: navigating between two hashes of one page would only scroll it
      await send('Page.navigate', { url: 'about:blank' })
      const loaded = once('Page.loadEventFired', 30000)
      await send('Page.navigate', { url: `${BASE}/?plates#${id}` })
      if (!(await loaded)) console.log(`  ${id}${size.suffix}: load timed out, capturing anyway`)
      await sleep(WAIT)
      const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 })
      if (!shot.data) { console.log(`  ${id}${size.suffix}: capture failed`); continue }
      const buf = Buffer.from(shot.data, 'base64')
      writeFileSync(join(OUT, `${id}${size.suffix}.jpg`), buf)
      bytes += buf.length
      console.log(`  ${id}${size.suffix}.jpg  ${(buf.length / 1024).toFixed(0)} kB`)
    }
  }
  console.log(`capture-plates: ${ids.length * SIZES.length} plates, ${(bytes / 1048576).toFixed(1)} MB in ${OUT}`)
  if (issues.length) console.log('capture-plates: page issues\n' + [...new Set(issues)].join('\n'))
}

main().then(() => finish(0), e => { console.log('capture-plates: ' + (e && e.message)); finish(1) })

#!/usr/bin/env node
// Copy check for the built site. Run after `npm run docs:build`:
//   npm run check                       (reads .vitepress/dist)
//   node scripts/check-copy.mjs --dist <dir>
//
// It reads every built page's visible text (aria-hidden subtrees, script, style, template and comments removed) and
// fails on:
//   - em dashes (the character or the entity) and emoji, anywhere in a page's text or its alt, aria-label, title and
//     meta copy;
//   - the banned strings below;
//   - a homepage figure that does not appear exactly once in the homepage's visible text;
//   - any Frozen Crow agency figure ($7M, $1MM, 7–10x, 5.0 rating) anywhere in dist, scripts included, since Eric
//     removed them everywhere (the certificate texture is drawn from data.js, so it is checked through the bundles);
//   - ericuldall@gmail.com anywhere in dist, any email address in a page other than eric@frozencrow.com, or a homepage
//     without eric@frozencrow.com;
//   - a STOPS id missing from the homepage, more or fewer than one h1, a chapter or foreword title missing from the
//     h2s, a work's title missing from the h3s, or a stop's body copy missing from the visible text;
//   - a held line (any string data.js only exports with SHOW_HELD = true) anywhere in dist, scripts included.
//   - an image in public/ (and so in dist) that carries GPS location data in its metadata (EXIF in a JPEG's APP1
//     segment or a PNG's eXIf chunk), or any image in dist that nothing in the built site references.
// It prints the number of held lines waiting for confirmation.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const flag = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null }
const DIST = resolve(flag('--dist') || args.find(a => !a.startsWith('--')) || join(ROOT, '.vitepress/dist'))
const DATA = join(ROOT, '.vitepress/theme/movement/data.js')

// banned anywhere in the visible copy; case-sensitive ones are words that only read wrong capitalised as written
const BANNED = [
  [/\byrs\b/i, "'yrs'"],
  [/Years Experience/i, "'Years Experience'"],
  [/25\+/, "'25+'"],
  [/Twenty/, "'Twenty'"],
  [/Rated skills/i, "'Rated skills'"],
  [/best-in-class/i, "'best-in-class'"],
  [/elegant/i, "'elegant'"],
  [/Revolutionizing/i, "'Revolutionizing'"],
  [/truly wonderful/i, "'truly wonderful'"],
  [/sturdy/i, "'sturdy'"],
  [/batteries-included/i, "'batteries-included'"],
  [/nine page builders/i, "'nine page builders'"],
  [/New This Year/i, "'New This Year'"],
  [/Lately/, "'Lately'"],
  [/KPI['’]s/, "'KPI's' (KPIs takes no apostrophe)"],
  [/hundreds of thousands/i, "'hundreds of thousands' (Restoration Media carries no dollar figure)"],
]
// Frozen Crow agency figures: removed by Eric, so none may ship anywhere (pages, alt and meta copy, or the scripts that
// draw the certificate)
const GONE = [
  [/\$7M/, "'$7M'"],
  [/\$1MM/, "'$1MM'"],
  [/7[–-]10x/, "'7–10x'"],
  [/5\.0 rating|5\.0-star|rating from verified clients/i, "'5.0 rating'"],
]
const EMAIL = 'eric@frozencrow.com'
const OLD_EMAIL = 'ericuldall@gmail.com'
const ANY_EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g
// each must appear exactly once in the homepage's visible text
// (the Frozen Crow agency figures are gone, see GONE; 2,524 is held with the rest of the AlfredCare perio result)
const FIGURES = ['30k+', '10k+', '4.8', '816', '60 seconds', '5%', '0.3.6']
// emoji: default-emoji characters, anything forced to emoji with VS16, and flags. Text-default symbols the copy uses
// (↗ ↑ ↓ ©) are not emoji.
const EMOJI = /\p{Emoji_Presentation}|\p{Extended_Pictographic}️|[\u{1F1E6}-\u{1F1FF}]/u
const EM_DASH = /—|&mdash;|&#8212;|&#x2014;/i

const fails = []
const warns = []
const fail = m => fails.push(m)

if (!existsSync(join(DIST, 'index.html'))) {
  console.error(`check-copy: no build at ${DIST} (run npm run docs:build first, or pass --dist <dir>)`)
  process.exit(1)
}

// ---- HTML to visible text ---------------------------------------------------------------------------------------

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr', 'param'])
const RAW = new Set(['script', 'style', 'template', 'noscript', 'textarea'])
const INLINE = new Set(['a', 'abbr', 'b', 'bdi', 'bdo', 'cite', 'code', 'data', 'dfn', 'em', 'i', 'kbd', 'mark', 'q', 's', 'samp', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'var'])
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', hellip: '…', copy: '©', larr: '←', rarr: '→', uarr: '↑', darr: '↓', nearr: '↗', times: '×', eacute: 'é' }
const decode = s => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) =>
  e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e.toLowerCase()] ?? m)
const norm = s => s.replace(/[\s ]+/g, ' ').trim()
const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/g
const attr = (attrs, name) => {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>\`]+))`, 'i').exec(attrs)
  return m ? decode(m[1] ?? m[2] ?? m[3] ?? '') : attrs.match(new RegExp(`\\s${name}(?=\\s|$)`, 'i')) ? '' : null
}
const ariaHidden = attrs => attr(attrs, 'aria-hidden') === 'true'

// visible text of the body, plus the attribute copy (alt, aria-label, title, placeholder) of visible elements
function visible(html) {
  const b = /<body[^>]*>([\s\S]*)<\/body>/i.exec(html)
  let src = (b ? b[1] : html).replace(/<!--[\s\S]*?-->/g, '')
  const out = []
  const attrsOut = []
  const stack = [] // {name, hidden}
  let pos = 0
  TAG.lastIndex = 0
  let m
  const hidden = () => stack.length > 0 && stack[stack.length - 1].hidden
  while ((m = TAG.exec(src))) {
    if (!hidden() && m.index > pos) out.push(src.slice(pos, m.index))
    pos = TAG.lastIndex
    const [, close, rawName, attrs, self] = m
    const name = rawName.toLowerCase()
    if (close) {
      const k = stack.map(s => s.name).lastIndexOf(name)
      if (k >= 0) stack.length = k
      if (!INLINE.has(name)) out.push(' ')
      continue
    }
    if (!INLINE.has(name)) out.push(' ')
    if (RAW.has(name)) {
      const end = new RegExp(`</${name}\\s*>`, 'ig')
      end.lastIndex = pos
      const e = end.exec(src)
      pos = TAG.lastIndex = e ? end.lastIndex : src.length
      continue
    }
    const h = hidden() || ariaHidden(attrs)
    if (!h) for (const a of ['alt', 'aria-label', 'title', 'placeholder']) { const v = attr(attrs, a); if (v) attrsOut.push(v) }
    if (VOID.has(name) || self) continue
    stack.push({ name, hidden: h })
  }
  if (!hidden() && pos < src.length) out.push(src.slice(pos))
  return { text: norm(decode(out.join(''))), attrs: attrsOut }
}

// head copy that ships to people: description and the social card text
function headCopy(html) {
  const h = /<head[^>]*>([\s\S]*?)<\/head>/i.exec(html)
  const out = []
  if (!h) return out
  const t = /<title>([\s\S]*?)<\/title>/i.exec(h[1])
  if (t) out.push(decode(t[1]))
  for (const m of h[1].matchAll(/<meta\b([^>]*)>/gi)) {
    const key = attr(m[1], 'name') || attr(m[1], 'property') || ''
    if (/^(description|og:title|og:description|og:image:alt|twitter:title|twitter:description)$/.test(key)) out.push(attr(m[1], 'content') || '')
  }
  return out
}

const headings = (html, level) => [...html.matchAll(new RegExp(`<h${level}\\b[^>]*>([\\s\\S]*?)</h${level}>`, 'gi'))].map(m => norm(decode(m[1].replace(/<[^>]+>/g, ''))))

function walk(dir) {
  const out = []
  for (const f of readdirSync(dir)) {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) out.push(...walk(p))
    else out.push(p)
  }
  return out
}
const files = walk(DIST)
const pages = files.filter(f => f.endsWith('.html'))
const texty = files.filter(f => /\.(html|js|mjs|css|json|txt|xml|svg|map)$/.test(f) && !/(^|\/)chroma\.vendors\.js$/.test(f))
let blobCache = null
const blobs0 = () => (blobCache ||= texty.map(f => [relative(DIST, f), readFileSync(f, 'utf8')]))

// ---- data.js, with and without the held lines --------------------------------------------------------------------

const dataSrc = readFileSync(DATA, 'utf8')
const load = src => import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'))
const D = await load(dataSrc)
const flipped = dataSrc.replace(/export const SHOW_HELD\s*=\s*false\b/, 'export const SHOW_HELD = true')
const DH = flipped === dataSrc ? D : await load(flipped)
const strings = (v, out = new Set(), seen = new Set()) => {
  if (typeof v === 'string') out.add(v)
  else if (v && typeof v === 'object' && !seen.has(v)) {
    seen.add(v)
    for (const x of Array.isArray(v) ? v : Object.values(v)) strings(x, out, seen)
  }
  return out
}
const shipped = strings(Object.fromEntries(Object.entries(D)))
const heldStrings = [...strings(Object.fromEntries(Object.entries(DH)))].filter(s => !shipped.has(s))
const heldCount = (D.STOPS || []).reduce((n, s) => n + ((s.held && s.held.length) || 0), 0)
if (D.SHOW_HELD) warns.push('SHOW_HELD is true: held lines are published')

// ---- checks -------------------------------------------------------------------------------------------------------

const home = readFileSync(join(DIST, 'index.html'), 'utf8')
const homeV = visible(home)

for (const p of pages) {
  const html = readFileSync(p, 'utf8')
  const name = relative(DIST, p)
  const v = visible(html)
  const copy = [v.text, ...v.attrs, ...headCopy(html)]
  if (EM_DASH.test(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ''))) fail(`${name}: em dash in the page`)
  const around = (c, i) => c.slice(Math.max(0, i - 40), i + 40)
  for (const c of copy) {
    const d = EM_DASH.exec(c)
    if (d) fail(`${name}: em dash in "${around(c, d.index)}"`)
    const e = EMOJI.exec(c)
    if (e) fail(`${name}: emoji ${JSON.stringify(e[0])} in "${c.slice(Math.max(0, e.index - 40), e.index + 40)}"`)
    for (const [re, label] of BANNED) {
      const b = re.exec(c)
      if (b) fail(`${name}: banned ${label} in "${c.slice(Math.max(0, b.index - 40), b.index + 40)}"`)
    }
  }
}

// figures: exactly once each on the homepage, matched as whole numbers (5.0 never counts inside 15.0 or 5.01)
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
for (const f of FIGURES) {
  const re = new RegExp(`(?<![\\d.,])${esc(f)}${/\d$/.test(f) ? '(?![\\d]|[.,]\\d)' : ''}`, 'g')
  const n = (homeV.text.match(re) || []).length
  if (n !== 1) fail(`index.html: figure ${f} appears ${n} times in the visible text (want exactly 1)`)
}

// the removed agency figures and the old address: nowhere in dist, pages or scripts
for (const [name, txt] of blobs0()) {
  for (const [re, label] of GONE) { const g = re.exec(txt); if (g) fail(`${name}: removed figure ${label} in "${txt.slice(Math.max(0, g.index - 40), g.index + 40).replace(/\s+/g, ' ')}"`) }
  if (txt.includes(OLD_EMAIL)) fail(`${name}: ${OLD_EMAIL} ships in dist`)
}
// one address on every page: eric@frozencrow.com, and the homepage must carry it
for (const p of pages) {
  const html = readFileSync(p, 'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, m => (/ld\+json/.test(m) ? m : ''))
  for (const m of html.matchAll(ANY_EMAIL)) if (m[0] !== EMAIL && !/\.(png|jpe?g|svg|webp|js|css)$/i.test(m[0])) fail(`${relative(DIST, p)}: email address ${m[0]} (only ${EMAIL} may appear)`)
}
if (!homeV.text.includes(EMAIL)) fail(`index.html: ${EMAIL} is not in the visible text`)
if (!home.includes(`mailto:${EMAIL}`)) fail(`index.html: no mailto:${EMAIL} link`)

// structure: stop ids, one h1, chapter and foreword h2s, work h3s and every stop's copy
const STOPS = D.STOPS || []
if (!STOPS.length) fail('data.js exports no STOPS')
for (const s of STOPS) if (!new RegExp(`\\sid="${esc(s.id)}"`).test(home)) fail(`index.html: no element with id="${s.id}"`)
const h1 = headings(home, 1)
if (h1.length !== 1) fail(`index.html: ${h1.length} h1 elements (want exactly 1)`)
const h2 = new Set(headings(home, 2))
const h3 = new Set(headings(home, 3))
for (const c of D.CHAPTERS || []) if (!h2.has(norm(c.title))) fail(`index.html: chapter title "${c.title}" is not an h2`)
for (const s of STOPS) {
  const t = norm(s.title || '')
  if (s.level === 2 && !h2.has(t)) fail(`index.html: "${s.title}" (#${s.id}) is not an h2`)
  if (s.level === 3 && !h3.has(t)) fail(`index.html: "${s.title}" (#${s.id}) is not an h3`)
  const copy = [s.standfirst, ...(s.body || []), ...(s.more || []), ...(s.deeper || []), s.credit, s.caption].filter(x => typeof x === 'string')
  for (const c of copy) if (!homeV.text.includes(norm(c))) fail(`index.html: copy of #${s.id} not in the visible text: "${c.slice(0, 70)}"`)
}

// held lines: nowhere in dist, not even one sentence of one. Scripts can escape quotes or non-ASCII, so each
// sentence's longest plain run is what's searched; a sentence that also ships in published copy is skipped.
const plainRun = s => s.split(/[^A-Za-z0-9 ,.;:()\-]+/).sort((a, b) => b.length - a.length)[0] || ''
const blobs = blobs0()
const shippedList = [...shipped]
for (const h of heldStrings) {
  for (const sentence of h.split(/(?<=[.!?])\s+/).map(x => x.trim()).filter(Boolean)) {
    if (shippedList.some(s => s.includes(sentence))) continue
    const run = plainRun(sentence).trim()
    const needle = run.length >= 16 ? run : sentence
    const hit = blobs.find(([, txt]) => txt.includes(needle))
    if (hit) fail(`${hit[0]}: held line ships in dist: "${sentence.slice(0, 70)}"`)
  }
}

// images: none may carry GPS location in its metadata, and none ships unreferenced (a photo nobody links is still public)
const IMG = /\.(jpe?g|png|webp|tiff?)$/i
// the TIFF structure inside EXIF: does IFD0 hold the GPSInfo pointer (tag 0x8825)?
function tiffHasGps(b, o) {
  if (o + 8 > b.length) return false
  const le = b[o] === 0x49
  const u16 = i => (le ? b.readUInt16LE(i) : b.readUInt16BE(i))
  const u32 = i => (le ? b.readUInt32LE(i) : b.readUInt32BE(i))
  const ifd = o + u32(o + 4)
  if (ifd + 2 > b.length) return false
  const n = u16(ifd)
  for (let k = 0; k < n; k++) { const e = ifd + 2 + k * 12; if (e + 2 > b.length) break; if (u16(e) === 0x8825) return true }
  return false
}
function hasGps(b) {
  if (b[0] === 0xff && b[1] === 0xd8) {
    // JPEG: walk the segments up to the image data; EXIF is APP1 with an 'Exif\0\0' header
    let i = 2
    while (i + 4 <= b.length && b[i] === 0xff) {
      const m = b[i + 1], len = b.readUInt16BE(i + 2)
      if (m === 0xda) break
      if (m === 0xe1 && b.toString('latin1', i + 4, i + 10) === 'Exif\0\0' && tiffHasGps(b, i + 10)) return true
      i += 2 + len
    }
    return false
  }
  if (b.readUInt32BE(0) === 0x89504e47) {
    // PNG: an eXIf chunk holds a bare TIFF block
    let i = 8
    while (i + 8 <= b.length) {
      const len = b.readUInt32BE(i), type = b.toString('latin1', i + 4, i + 8)
      if (type === 'eXIf' && tiffHasGps(b, i + 8)) return true
      if (type === 'IEND') break
      i += 12 + len
    }
    return false
  }
  return false
}
const PUBLIC = join(ROOT, 'public')
for (const f of [...(existsSync(PUBLIC) ? walk(PUBLIC) : []), ...files].filter(f => IMG.test(f))) {
  if (hasGps(readFileSync(f))) fail(`${relative(ROOT, f)}: the image's metadata carries a GPS location (strip it, or don't publish the file)`)
}
const refText = blobs0().map(([, t]) => t).join('\n')
for (const f of files.filter(f => IMG.test(f) || /\.(svg|gif)$/i.test(f))) {
  const rel = relative(DIST, f).split(sep).join('/')
  const base = rel.split('/').pop()
  // the plates are named by stop id in HomeMovement (plates/<id>.jpg), so their directory counts as their reference
  if (/^plates\//.test(rel) ? !refText.includes('plates/') : !refText.includes(base)) fail(`${rel}: an image in dist that nothing in the site references`)
}

// canvas copy the scene draws is not in the HTML; an em dash in a script still reaches people through it
for (const [name, txt] of blobs) if (/\.m?js$/.test(name) && txt.includes('—')) warns.push(`${name}: contains an em dash (check any canvas text it draws)`)

// ---- report -------------------------------------------------------------------------------------------------------

console.log(`check-copy: ${pages.length} pages in ${relative(process.cwd(), DIST) || '.'}`)
console.log(`check-copy: ${heldCount} held lines waiting for confirmation (${heldStrings.length} held strings kept out of dist)`)
for (const w of warns) console.log(`warn: ${w}`)
if (fails.length) {
  for (const f of fails) console.log(`FAIL: ${f}`)
  console.log(`check-copy: ${fails.length} failure${fails.length === 1 ? '' : 's'}`)
  process.exit(1)
}
console.log('check-copy: pass')

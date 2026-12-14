/* ======================================================================
   Movement: a hand-wound watch movement on a watchmaker's bench.
   Ported from the design artifact (scene.js + the shared helpers it uses).
   Client only. createMovement(stageEl, opts) loads three on demand and builds the
   scene into the stage's canvas. Page scroll drives the camera through the stops
   (tour.set), and Look around (or ctrl+wheel) frees it (explore mode).
   ====================================================================== */
import { CONTACT, MILES, MV_RESULTS, RESULTS_FOOT, MV_PART, MV_NOTE, host } from './data.js'
import { webglOK } from './gl.js'

// three r128 namespace, set once ./three-ns.js has loaded (the scene's helpers read it like the old global)
let THREE = null
let threeP = null
// `pending` lets the caller start the download in parallel with this module (HomeMovement does)
function loadThree(pending) {
  if (THREE) return Promise.resolve(THREE)
  if (!threeP) threeP = (pending || import('./three-ns.js')).then(m => { THREE = m.THREE; return THREE }, err => { threeP = null; throw err })
  return threeP
}

// ---------------------------------------------------------------- shared helpers (from the artifact)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, rnd = (a, b) => a + Math.random() * (b - a)
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
function hash2(i, j) { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967295 }
function vnoise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf); return lerp(lerp(hash2(xi, yi), hash2(xi + 1, yi), u), lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), u), v) }
function fbm(x, y) { let s = 0, a = .5, f = 1; for (let o = 0; o < 4; o++) { s += a * vnoise(x * f + 11.3, y * f + 7.1); f *= 2.03; a *= .5 } return s }
// Orange County
const LAT = 33.66, LON = -117.99
function sunPos(ms) {
  const rad = Math.PI / 180, d = (ms - 946728000000) / 864e5, g = (357.529 + .98560028 * d) * rad, q = 280.459 + .98564736 * d
  const L = (q + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * rad, e = (23.439 - .00000036 * d) * rad
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L))
  const gmst = ((18.697374558 + 24.06570982441908 * d) % 24 + 24) % 24; let Hh = (gmst * 15 + LON) * rad - ra; Hh = Math.atan2(Math.sin(Hh), Math.cos(Hh))
  const la = LAT * rad, alt = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(Hh))
  const cs = clamp(-Math.tan(la) * Math.tan(dec), -1, 1)
  return { alt: alt / rad, H: Hh / rad, Hset: Math.acos(cs) / rad }
}
function mkc(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')] }
const ocParts = () => { const f = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(new Date()), g = k => +((f.find(p => p.type === k) || {}).value || 0); return { h: g('hour') % 24, m: g('minute'), s: g('second') } }
function x3r(cv) { const T = THREE, r = new T.WebGLRenderer({ canvas: cv, antialias: true }); r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75)); r.outputEncoding = T.sRGBEncoding; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.1; return r }
function x3t(c, rep) { const T = THREE, t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = 8; if (rep) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rep[0], rep[1]) } return t }
function x3ndc(cv, ev, v) { const b = cv.getBoundingClientRect(); v.set((ev.clientX - b.left) / b.width * 2 - 1, -((ev.clientY - b.top) / b.height) * 2 + 1); return { x: ev.clientX - b.left, y: ev.clientY - b.top } }
function x3tip(el, txt, p) { if (!txt) { if (!el.hidden) el.hidden = true; return } if (el.textContent !== txt) el.textContent = txt; el.hidden = false; el.style.left = p.x + 'px'; el.style.top = p.y + 'px' }
const ease3 = u => u < .5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2
// Orange County weekday and day for the day-date window ('SUN 13')
function ocDate() {
  try { const f = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', weekday: 'short', day: 'numeric' }).formatToParts(new Date()), g = k => (f.find(p => p.type === k) || {}).value || ''; return `${g('weekday')} ${g('day')}`.toUpperCase().trim() } catch (_) { return '' }
}

export { webglOK }

/* ---------------------------------------------------------------- the movement */
// Units are millimetres. Movement-local frame: x toward the crown (3 o'clock), y toward 6 o'clock, z up from the main plate (bridge side).
const MV_PT = { C: [0, 0], T: [-3.28, 4.29], F: [0, 8.2], E: [-4.04, 11.59], P: [-6.675, 10.63], L: [-10, 6.6], B: [5.3, -3.06], W: [11.39, -1.43], K: [-14.9, 1.3] }
// authored macro shots: local point, yaw, pitch, distance, side (0 bridges up, 1 dial up)
const MV_SHOT = {
  barrel: { p: [5.3, -3.06, 4.3], yaw: .35, pitch: .95, dist: 30, side: 0 },
  train: { p: [-1.8, 6.4, 2.4], yaw: -.25, pitch: .9, dist: 27, side: 0 },
  escapement: { p: [-5.3, 11.0, 1.1], yaw: -.6, pitch: 1.2, dist: 19, side: 0, ap: .55 },
  balance: { p: [-11.2, 4.4, 2.3], yaw: -.85, pitch: 1.0, dist: 19, side: 0 },
  regulator: { p: [-12.2, 4.2, 4.1], yaw: -.35, pitch: 1.02, dist: 14, side: 0 },
  jewels: { p: [0, 8.2, 3.95], yaw: .12, pitch: .82, dist: 12, side: 0 },
  screws: { p: [3.2, -14.6, 4.12], yaw: .2, pitch: .78, dist: 15, side: 0, ap: .6 },
  // low and from the side, so the polished case flank and the crown's flutes reflect the overhead softbox
  crown: { p: [23.0, -1.2, 1.6], yaw: .74, pitch: .2, dist: 26, side: 0, ap: .45 },
  seconds: { p: [0, 7.4, -2.3], yaw: 0, pitch: 1.0, dist: 36, side: 1 },
  sea: { p: [0, -9.6, -2.3], yaw: 0, pitch: .95, dist: 30, side: 1 },
  // the tour's Detail shots and the faces it settles on
  // yaw .82 and -1.65 put the cock engraving (FROZEN CROW · EST. 2019) and the OPTIMUS micro text level and upright on screen
  // the point sits .75 mm along the engraving toward 2019 and the lens backs off to 10.5, so the whole line fits left of the panel;
  // on a tall screen (no side offset) it centres on the engraving and backs off far enough for the line to fit the width
  cock: { p: [-12.73, 5.15, 3.8], pPhone: [-13.2, 4.64, 3.8], yaw: .82, pitch: 1.1, dist: 10.5, distPhone: 19, side: 0, ap: .5 },
  stud: { p: [-8.2, 6.4, 4.0], yaw: -1.65, pitch: 1.08, dist: 7, side: 0, ap: .5 },
  // straight down through the escape-wheel window: the fork with a ruby stone either side of the bridge arm, the teeth around them
  // the entry stone where it locks on a tooth, from a little further out so the pallet arbor's jewel above it stays small
  pallet: { p: [-5.08, 9.63, 1.09], yaw: -1.22, pitch: 1.3, dist: 11.5, side: 0, ap: .42 },
  brake: { p: [-8.2, 4.0, 2.2], yaw: -.6, pitch: 1.0, dist: 26, side: 0 },
  // looking down onto bare plate between the bridges: perlage across the focal plane, the train bridge's edge, a blued
  // screw and a jewel in reach, stopped down so the bridge in front reads as a bridge
  plate: { p: [11.0, 4.6, .15], yaw: .62, pitch: .78, dist: 15, side: 0, ap: .35 },
  rim: { p: [0, -19.1, 4.9], yaw: .05, pitch: .55, dist: 28, side: 0, ap: .5 },
  bridges: { p: [0, 0, 2.5], yaw: .2, pitch: 1.1, dist: 62, side: 0 },
  dialWhole: { p: [0, 0, -2.4], yaw: 0, pitch: 1.15, dist: 62, side: 1 },
  date: { p: [10.6, 0, -2.3], yaw: .3, pitch: 1.0, dist: 22, side: 1 },
  dateM: { p: [10.6, 0, -2.3], yaw: .25, pitch: 1.1, dist: 10.5, side: 1, ap: .5 },
  reserve: { p: [-10.2, 0, -2.3], yaw: -.3, pitch: 1.0, dist: 24, side: 1 },
  reserveM: { p: [-10.0, 0, -2.4], yaw: -.25, pitch: 1.1, dist: 12, side: 1, ap: .5 },
}
// bench shots (world mm). t names a point the build computes when it is a string; distPhone replaces the x1.45 rule on tall screens.
// home is the opening frame: its distance comes from resize() (82, or 110 and 140 on tall screens).
const MV_BENCH = {
  home: { home: true },
  whole: { t: [0, 12, 0], yaw: .55, pitch: .62, dist: 46 },
  cert: { t: 'certC', yaw: -.3, pitch: 1.12, dist: 175, distPhone: 320 },
  holder: { t: [-6.1, 7, 22.8], yaw: .35, pitch: .32, dist: 60 },
  // the loupe on the mat with the certificate and the window behind it (at 65 mm it filled the frame)
  loupe: { t: [-64, 12, -62], yaw: .62, pitch: .42, dist: 140 },
  tray: { t: [84, 3, -58], yaw: .2, pitch: .95, dist: 70 },
  tweezers: { t: [74, 2, 60], yaw: .9, pitch: .55, dist: 55 },
  card: { t: 'cardC', yaw: .25, pitch: 1.2, dist: 150, distPhone: 280 },
  // three-quarter on the bottle (the authored pose looked down its axis, end on)
  oiler: { t: [-106, 3, -52], yaw: -.45, pitch: .42, dist: 92 },
}
// the long take, keyed by stop id: cam is the Part pose, detail the push the dwell scrolls into, brake the pose while the crown is
// pulled. via is the least distance a move into the stop pulls out to, lift raises the target mid-move, creep is the push during a
// hold without a detail, lamp 'bench' brings the lamp along, glow 'jewels' warms the rubies during the hold. co moves the callout
// anchor off the Part point (movement-local for a shot) where the label would otherwise cover what the stop is showing.
const MV_CAM = {
  top: { cam: 'bench:home', creep: 0 },
  foreword: { cam: 'bench:whole', creep: .06 },
  'frozen-crow': { cam: 'shot:balance', detail: 'shot:cock' },
  optimus: { cam: 'shot:regulator', detail: 'shot:stud' },
  'carrier-crow': { cam: 'shot:jewels', glow: 'jewels', coUp: true },
  // co: the right leaf's top edge beside its Results heading, so the label reads out over the mat and never across the line
  // oy: the frame rides 5% higher on a desktop, so the left leaf's seal sits clear above the panel column's upper bars (a
  // lens folds Carrier Crow to a bar there) as well as above the Results panel
  results: { cam: 'bench:cert', lift: 30, lamp: 'bench', co: [31, 2, -131], oy: .05 },
  // lift 30 mirrors the crane up to the certificate, so the way back down clears the paper
  'agent-vault': { cam: 'shot:escapement', detail: 'shot:pallet', brake: 'shot:brake', lift: 30 },
  // key: the lamp comes round to the front left of the case for this shot, so the crown's flutes and the polished case
  // flank catch a key light instead of sitting in the lamp's shadow (world mm: lamp position and its aim)
  'wp-mcp': { cam: 'shot:crown', via: 45, co: [21.2, 0, 2.15], coUp: true, key: { p: [106, 215, 236], t: [23.4, 12.6, 1.9], angle: .3 } },
  'on-the-dial': { cam: 'shot:dialWhole', via: 75 },
  alfredcare: { cam: 'shot:date', detail: 'shot:dateM', co: [10.6, 1.25, -2.3] },
  franfunnel: { cam: 'shot:seconds' },
  // coL: the label reads to the reticle's left (over the dial) instead of across the reserve hand
  wading: { cam: 'shot:reserve', detail: 'shot:reserveM', co: [-11.55, 0, -2.4], coL: true },
  'catch-fishies': { cam: 'shot:sea' },
  underneath: { cam: 'shot:bridges', via: 75 },
  'api-core': { cam: 'shot:barrel' },
  // co: the centre wheel's teeth below the train bridge, left of the panel (the fourth wheel's rim, the first choice,
  // sits under the panel's left edge through the hold); the label reads left across the bridge arm, under its jewel
  monogit: { cam: 'shot:train', co: [1.2, 3.4, 2.2] },
  'local-hud': { cam: 'shot:plate' },
  'restoration-media': { cam: 'bench:holder', lift: 20, lamp: 'bench' },
  snackos: { cam: 'bench:loupe', lift: 25, lamp: 'bench' },
  chroma: { cam: 'bench:tray', lift: 25, lamp: 'bench' },
  amino: { cam: 'bench:tweezers', lift: 20, lamp: 'bench' },
  history: { cam: 'bench:card', lamp: 'bench' },
  'open-source': { cam: 'bench:oiler', lift: 25, lamp: 'bench' },
  // co: on the engraved address itself, with the label lifted off the line
  contact: { cam: 'shot:rim', lift: 15, co: [-3.2, -18.85, 4.92], coUp: true },
  materials: { cam: 'bench:home' },
}
// bench layout (world mm): service card front left, certificate back right, both inside the home frame
const MV_LAYOUT = { card: [-42, .35, 4], cardR: -.8, cert: [-5, .35, -120], certR: -.8 }
// opening: low and raking on a timing screw of the balance (screw angle about the balance axis, camera pose)
const MV_INTRO = { screw: -.8, yaw: .72, pitch: .5, dist: 12 }
// the faces the canvas textures draw with (loaded site-wide through the Google Fonts link in config.mts)
const MV_FONTS = ['400 20px "Inter Tight"', '500 20px "Inter Tight"', '600 20px "Inter Tight"', '400 20px "IBM Plex Mono"', '500 20px "IBM Plex Mono"', '500 40px "Cormorant Garamond"', '600 40px "Cormorant Garamond"', 'italic 500 40px "Cormorant Garamond"', 'italic 600 40px "Cormorant Garamond"']
const HINT_MOUSE = 'Scroll to follow the work · drag to look around · click a part to go to it'
const HINT_TOUCH = 'Swipe to follow · drag to turn · tap a part'
const HINT_EXPLORE = 'Looking around · scroll to zoom · Esc goes back to the tour'
const HINT_EXPLORE_TOUCH = 'Looking around · pinch to zoom · Done goes back'
const HINT_RM = 'Run for 10 s starts the movement for ten seconds'
const CV_EXPLORE = "A hand-wound watch movement on a watchmaker’s bench. Drag to turn it, scroll to zoom, F flips it, W winds, H pulls the crown and L turns the lamp off. Esc goes back to the tour."
// the 'Show in the movement' glyph, used when the page leaves the callout empty
const RETICLE = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="8" cy="8" r="1.6" fill="currentColor"/><path d="M8 1.75v2M8 12.25v2M1.75 8h2M12.25 8h2" stroke="currentColor" stroke-width="1.3"/></svg>'
// power-reserve hand: pointing at the dial centre is rotation.z = pi/2; full sits 50 degrees toward 12, the floor of the wind (.42) a sixth up
const RES_BASE = Math.PI / 2, RES_A = 50 * Math.PI / 180

function mv_lc(h) { return new THREE.Color(h).convertSRGBToLinear() }
function mv_cap(px, py, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / l)) : 0, ex = px - a[0] - dx * t, ey = py - a[1] - dy * t; return Math.sqrt(ex * ex + ey * ey) }
function mv_cir(px, py, c) { return Math.hypot(px - c[0], py - c[1]) }
function mv_smin(a, b, k) { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25 }
// marching squares: every closed zero-isoline of f inside the box
function mv_contours(f, x0, y0, x1, y1, st) {
  const nx = Math.ceil((x1 - x0) / st) + 1, ny = Math.ceil((y1 - y0) / st) + 1, v = new Float32Array(nx * ny), NH = nx * ny
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let d = (i === 0 || j === 0 || i === nx - 1 || j === ny - 1) ? 1 : f(x0 + i * st, y0 + j * st); if (d === 0) d = 1e-7; v[j * nx + i] = d }
  const P = new Map(), adj = new Map()
  const pt = k => { let p = P.get(k); if (p) return p; if (k < NH) { const j = Math.floor(k / nx), i = k - j * nx, a = v[k], b = v[k + 1]; p = [x0 + (i + a / (a - b)) * st, y0 + j * st] } else { const kk = k - NH, j = Math.floor(kk / nx), i = kk - j * nx, a = v[kk], b = v[kk + nx]; p = [x0 + i * st, y0 + (j + a / (a - b)) * st] } P.set(k, p); return p }
  const link = (a, b) => { if (!adj.has(a)) adj.set(a, []); if (!adj.has(b)) adj.set(b, []); adj.get(a).push(b); adj.get(b).push(a) }
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = v[j * nx + i], b = v[j * nx + i + 1], c = v[(j + 1) * nx + i + 1], d = v[(j + 1) * nx + i]
    const code = (a < 0 ? 1 : 0) | (b < 0 ? 2 : 0) | (c < 0 ? 4 : 0) | (d < 0 ? 8 : 0); if (code === 0 || code === 15) continue
    const e0 = j * nx + i, e1 = NH + j * nx + i + 1, e2 = (j + 1) * nx + i, e3 = NH + j * nx + i, m = (a + b + c + d) / 4
    switch (code) {
      case 1: case 14: link(e3, e0); break; case 2: case 13: link(e0, e1); break; case 3: case 12: link(e3, e1); break
      case 4: case 11: link(e1, e2); break; case 6: case 9: link(e0, e2); break; case 7: case 8: link(e3, e2); break
      case 5: if (m < 0) { link(e0, e1); link(e2, e3) } else { link(e3, e0); link(e1, e2) } break
      case 10: if (m < 0) { link(e3, e0); link(e1, e2) } else { link(e0, e1); link(e2, e3) } break
    }
  }
  const seen = new Set(), loops = []
  for (const k0 of adj.keys()) {
    if (seen.has(k0)) continue; const loop = []; let prev = -1, k = k0
    while (k !== undefined && !seen.has(k)) { seen.add(k); loop.push(pt(k)); const n = adj.get(k); const nk = n[0] !== prev ? n[0] : n[1]; prev = k; k = nk }
    if (loop.length > 8) loops.push(loop)
  }
  return loops
}
function mv_area(l) { let s = 0; for (let i = 0; i < l.length; i++) { const p = l[i], q = l[(i + 1) % l.length]; s += p[0] * q[1] - q[0] * p[1] } return s / 2 }
function mv_sdfShape(f, box, st) {
  const T = THREE, L = mv_contours(f, box[0], box[1], box[2], box[3], st).map(l => l.filter((p, i) => i % 2 === 0)).filter(l => l.length > 5)
  L.sort((a, b) => Math.abs(mv_area(b)) - Math.abs(mv_area(a)))
  const V = l => l.map(p => new T.Vector2(p[0], p[1]))
  const s = new T.Shape(V(L[0])); for (let i = 1; i < L.length; i++) s.holes.push(new T.Path(V(L[i]))); return s
}
function mv_ring(n, r, a0) { const T = THREE, pts = []; for (let i = 0; i < n; i++) { const a = (a0 || 0) + i / n * Math.PI * 2; pts.push(new T.Vector2(Math.cos(a) * r, Math.sin(a) * r)) } return pts }
// a rounded rectangle centred on (cx, cy), counter-clockwise, n points per corner
function mv_rrect(cx, cy, w, h, r, n) {
  const T = THREE, pts = [], hw = w / 2 - r, hh = h / 2 - r; n = n || 6
  for (const [qx, qy, a0] of [[hw, hh, 0], [-hw, hh, Math.PI / 2], [-hw, -hh, Math.PI], [hw, -hh, Math.PI * 1.5]])
    for (let i = 0; i <= n; i++) { const a = a0 + i / n * Math.PI / 2; pts.push(new T.Vector2(cx + qx + Math.cos(a) * r, cy + qy + Math.sin(a) * r)) }
  return pts
}
// a wheel or pinion outline with rounded (ogival) teeth, spoke windows and an arbor hole
function mv_gearShape(N, m, o) {
  const T = THREE; o = o || {}; const r = m * N / 2, ad = m * (o.ad || 1), de = m * (o.de || 1.3), hw = Math.PI / N * (o.tw || .47), rr = r - de, K = o.K || 6, pts = []
  const P = (a, rad) => pts.push(new T.Vector2(Math.cos(a) * rad, Math.sin(a) * rad))
  for (let i = 0; i < N; i++) {
    const f = i * 2 * Math.PI / N, g = Math.PI / N
    P(f - g, rr); P(f - hw * 1.1, rr); P(f - hw, r - de * .3)
    for (let k = 0; k <= K; k++) { const s = -Math.cos(Math.PI * k / K); P(f + hw * s, r + ad * Math.sqrt(Math.max(0, 1 - s * s))) }
    P(f + hw, r - de * .3); P(f + hw * 1.1, rr)
  }
  const s = new T.Shape(pts)
  if (o.spokes) {
    const S = o.spokes, w = o.sw || m * 3, rin = rr - (o.rim || m * 4), hub = o.hub || m * 9
    for (let k = 0; k < S; k++) {
      const a0 = k * 2 * Math.PI / S + (o.rot || 0), a1 = a0 + 2 * Math.PI / S, ao = Math.asin(Math.min(.95, w / rin)), ai = Math.asin(Math.min(.95, w / hub)), hp = [], n = 28
      for (let q = 0; q <= n; q++) { const a = a0 + ao + (a1 - a0 - 2 * ao) * q / n; hp.push(new T.Vector2(Math.cos(a) * rin, Math.sin(a) * rin)) }
      for (let q = 0; q <= n / 2; q++) { const a = a1 - ai - (a1 - a0 - 2 * ai) * q / (n / 2); hp.push(new T.Vector2(Math.cos(a) * hub, Math.sin(a) * hub)) }
      s.holes.push(new T.Path(hp))
    }
  }
  if (o.arbor) s.holes.push(new T.Path(mv_ring(20, o.arbor).reverse()))
  return s
}
// club teeth, mirrored so the locking face leads as the wheel turns clockwise
function mv_escShape() {
  const T = THREE, N = 15, rr = 1.5, rt = 2.3, pts = [], p = 2 * Math.PI / N
  const P = (a, rad) => pts.push(new T.Vector2(Math.cos(-a) * rad, Math.sin(-a) * rad))
  for (let i = 0; i < N; i++) { const f = i * p; P(f, rr); P(f + .12 * p, rr + .18); P(f + .46 * p, rt); P(f + .56 * p, rt - .04); P(f + .6 * p, rt - .32); P(f + .72 * p, rr + .22); P(f + .9 * p, rr + .03) }
  const s = new T.Shape(pts); const hub = .42, rin = 1.22
  for (let k = 0; k < 4; k++) {
    const a0 = k * Math.PI / 2 + .2, a1 = a0 + Math.PI / 2, ao = Math.asin(.16 / rin), ai = Math.asin(.16 / hub), hp = []
    for (let q = 0; q <= 20; q++) { const a = a0 + ao + (a1 - a0 - 2 * ao) * q / 20; hp.push(new T.Vector2(Math.cos(a) * rin, Math.sin(a) * rin)) }
    for (let q = 0; q <= 8; q++) { const a = a1 - ai - (a1 - a0 - 2 * ai) * q / 8; hp.push(new T.Vector2(Math.cos(a) * hub, Math.sin(a) * hub)) }
    s.holes.push(new T.Path(hp))
  }
  return s
}
function mv_ratchetShape(N, r, de) {
  const T = THREE, pts = [], p = 2 * Math.PI / N
  for (let i = 0; i < N; i++) { const f = i * p; pts.push(new T.Vector2(Math.cos(f) * (r - de), Math.sin(f) * (r - de))); pts.push(new T.Vector2(Math.cos(f + .82 * p) * r, Math.sin(f + .82 * p) * r)); pts.push(new T.Vector2(Math.cos(f + .9 * p) * (r - .04), Math.sin(f + .9 * p) * (r - .04))) }
  return new T.Shape(pts)
}
function mv_ext(shape, depth, bev, seg) { const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelSegments: seg || 1, curveSegments: 10 }); g.translate(0, 0, bev); return g }
function mv_lathe(prof, seg) { const T = THREE, g = new T.LatheGeometry(prof.map(p => new T.Vector2(p[0], p[1])), seg || 64); g.rotateX(Math.PI / 2); return g }
function mv_cyl(r, h, seg, z0, open) { const g = new THREE.CylinderGeometry(r, r, h, seg || 24, 1, !!open); g.rotateX(Math.PI / 2); g.translate(0, 0, (z0 || 0) + h / 2); return g }
// merge geometries (position, normal, uv, optional vertex color) into one non-indexed BufferGeometry
function mv_merge(list, withColor) {
  const T = THREE; let n = 0; const parts = []
  for (const it of list) { let g = it.g.index ? it.g.toNonIndexed() : it.g.clone(); if (it.m) g.applyMatrix4(it.m); if (!g.attributes.normal) g.computeVertexNormals(); parts.push([g, it.c]); n += g.attributes.position.count }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = withColor ? new Float32Array(n * 3) : null; let o = 0
  for (const [g, c] of parts) {
    const k = g.attributes.position.count; pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3)
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2)
    if (col) { const cc = c || [1, 1, 1]; for (let i = 0; i < k; i++) { col[(o + i) * 3] = cc[0]; col[(o + i) * 3 + 1] = cc[1]; col[(o + i) * 3 + 2] = cc[2] } }
    o += k; g.dispose()
  }
  const out = new T.BufferGeometry(); out.setAttribute('position', new T.BufferAttribute(pos, 3)); out.setAttribute('normal', new T.BufferAttribute(nor, 3)); out.setAttribute('uv', new T.BufferAttribute(uv, 2)); if (col) out.setAttribute('color', new T.BufferAttribute(col, 3))
  out.computeBoundingSphere(); return out
}
function mv_m4(x, y, z, rz, rx, s) { const T = THREE, m = new T.Matrix4(); m.compose(new T.Vector3(x || 0, y || 0, z || 0), new T.Quaternion().setFromEuler(new T.Euler(rx || 0, 0, rz || 0)), new T.Vector3(s || 1, s || 1, s || 1)); return m }
// text set along an arc on a 2D canvas (top: letters stand outward, otherwise inward)
function mv_arcText(x, txt, cx, cy, R, a0, top, sp) {
  sp = sp || 1.12; const ws = [...txt].map(ch => x.measureText(ch).width * sp), tot = ws.reduce((a, b) => a + b, 0); let a = top ? a0 - tot / (2 * R) : a0 + tot / (2 * R);
  [...txt].forEach((ch, i) => { const h = ws[i] / (2 * R); a += top ? h : -h; x.save(); x.translate(cx + Math.cos(a) * R, cy + Math.sin(a) * R); x.rotate(top ? a + Math.PI / 2 : a - Math.PI / 2); x.fillText(ch, 0, 0); x.restore(); a += top ? h : -h })
}
// one onBeforeCompile for every finished metal; the finish is chosen by the MV_FIN define
function mv_obc(sh) {
  Object.assign(sh.uniforms, this.userData.u)
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP; varying vec3 vON; varying vec3 vTX; varying vec3 vTY;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
vOP=position; vON=objectNormal;
#ifdef USE_INSTANCING
vTX=normalize(normalMatrix*mat3(instanceMatrix)*vec3(1.,0.,0.)); vTY=normalize(normalMatrix*mat3(instanceMatrix)*vec3(0.,1.,0.));
#else
vTX=normalize(normalMatrix*vec3(1.,0.,0.)); vTY=normalize(normalMatrix*vec3(0.,1.,0.));
#endif`)
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vOP; varying vec3 vON; varying vec3 vTX; varying vec3 vTY;
uniform vec4 uSw; uniform sampler2D uEng; uniform vec4 uEngX; uniform vec4 uF;
float mvH(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float mvN(float x,float per){ float i=floor(x), f=fract(x); return mix(mvH(vec2(mod(i,per),1.7)),mvH(vec2(mod(i+1.,per),1.7)),f*f*(3.-2.*f)); }`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec2 p=vOP.xy; float up=smoothstep(.86,.985,vON.z), top=smoothstep(.86,.985,abs(vON.z)); vec2 g=vec2(0.); float rg=0.;
#if MV_FIN==1
  // perlage: overlapping circular spots, each with swirled grain
  float cs=uF.x, R=cs*.64, rowH=cs*.8660254, j0=floor(p.y/rowH), bo=-1.; vec2 best=vec2(9.);
  for(int dj=-1;dj<=1;dj++){ float j=j0+float(dj), off=mod(j,2.)*.5*cs, i0=floor((p.x-off)/cs);
    for(int di=-1;di<=1;di++){ float i=i0+float(di); vec2 d=p-vec2(i*cs+off,j*rowH); float o=j*1000.+i; if(dot(d,d)<R*R&&o>bo){bo=o;best=d;} } }
  float r=length(best)/R; vec2 dir=best/max(length(best),1e-4), tg=vec2(-dir.y,dir.x);
  float sa=atan(best.y,best.x)/6.2831853+.5, sx=sa*24.+r*6.;
  float fc=1.-smoothstep(.2,.6,fwidth(r*3.)), fs=1.-smoothstep(.3,.8,fwidth(sx)), fa=1.-smoothstep(.35,.9,fwidth(r*40.));
  g=tg*(mvN(sx,24.)-.5)*.35*fc*fs+dir*(mvN(r*40.,1e5)-.5)*.06*fa;
  rg=(mvH(vec2(bo,3.1))-.5)*.08*fc;
#elif MV_FIN==2
  // Cotes de Geneve: straight stripes, each a soft crowned profile with a crisp edge and curved cutter marks
  vec2 D=normalize(uF.xy), Dp=vec2(-D.y,D.x); float u=dot(p,D)/uF.z;
  float s=fract(u), q=(s-.5)*2., fs=1.-smoothstep(.05,.2,fwidth(u));
  g=D*(q*.26-sign(q)*smoothstep(.82,1.,abs(q))*.16)*fs;
  float kk=floor(u); vec2 ac=D*((kk+.5)*uF.z)+Dp*(uF.w-1.8*uF.z); float rr=length(p-ac)*90.;
  float fsArc=1.-smoothstep(.25,.9,fwidth(rr));
  g+=normalize(p-ac)*(mvN(rr,1e5)-.5)*.2*fsArc;
  rg=(mvN(rr*.37,1e5)-.5)*.08*fsArc-abs(q)*.03;
#elif MV_FIN==3
  // sunburst: radial brushing, octaves cross-faded as the lines get finer than a few pixels
  float a=atan(p.y,p.x)/6.2831853+.5; float k=a*uF.x; float k2=fract(a+.5)*uF.x;
  float lf=log2(max(min(fwidth(k),fwidth(k2))*2.2,1e-4)); float lk=clamp(floor(lf),0.,log2(uF.x)-3.), lt=lf>=0.?fract(lf):0.;
  float sc=exp2(lk), per=uF.x/sc;
  vec2 tg=vec2(-sin(a*6.2831853),cos(a*6.2831853));
  float n0=mvN(k/sc,per)-.5+(mvN(k/sc*2.,per*2.)-.5)*.5, n1=mvN(k/sc*.5,per*.5)-.5+(mvN(k/sc,per)-.5)*.5;
  float nn=mix(n0,n1,lt)/(1.+lk*.15);
  g=tg*nn*.12; rg=nn*.06;
#endif
  vec2 eu=(p-uEngX.xy)/uEngX.z+.5; float eng=0.;
  if(uEngX.w>.5&&eu.x>0.&&eu.x<1.&&eu.y>0.&&eu.y<1.){ float qi=uEngX.w-1.; vec2 au=(clamp(eu,.004,.996)+vec2(mod(qi,2.),1.-floor(qi/2.)))*.5; eng=texture2D(uEng,au).a*up; }
  g*=(1.-eng);
  normal=normalize(normal+(vTX*g.x+vTY*g.y)*top);
  roughnessFactor=clamp(roughnessFactor+rg*top,.09,1.);
  float bev=(1.-top)*smoothstep(.12,.3,abs(vON.z));
  roughnessFactor=mix(roughnessFactor,.08,bev*uSw.w);
#if MV_FIN==4
  // blued steel: the slot is cut into the head, the color shifts toward violet at grazing angles
  float sl=(1.-smoothstep(.06,.08,abs(vOP.y)))*step(abs(vOP.x),.5)*smoothstep(.1,.12,vOP.z);
  float fr=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),1.4);
  diffuseColor.rgb*=mix(vec3(.02,.05,.42),vec3(.09,.16,.68),fr)*(1.-.94*sl);
  normal=normalize(normal+vTY*sign(vOP.y)*sl*.6);
#elif MV_FIN==5
  // case: polished bezel on the flats, vertical brushing on the flank
  float flank=1.-smoothstep(.35,.7,abs(vON.z)); float ca=atan(p.y,p.x); vec2 ct=vec2(-sin(ca),cos(ca));
  float bx=ca*1250.; float fb=1.-smoothstep(.3,.9,fwidth(bx)); float nb=mvN(bx,1e5)-.5;
  normal=normalize(normal+(vTX*ct.x+vTY*ct.y)*nb*.18*fb*flank);
  roughnessFactor=mix(.05,.3+nb*.06*fb,flank);
#endif
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.006,.005,.005),eng);
  roughnessFactor=mix(roughnessFactor,.3,eng); metalnessFactor=mix(metalnessFactor,0.,eng);
}`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ float sw=uSw.y*exp(-pow((dot(vOP.xy,vec2(.7071))-mix(-uSw.z,uSw.z,uSw.x))/(uSw.z*.35),2.)); totalEmissiveRadiance+=vec3(1.,.86,.64)*sw*1.6; }`)
}
// depth of field, gathered at half resolution: CoC from linear depth, golden-angle taps weighted by their own CoC (no halo) and by 1/(1+luma) so single bright taps don't swirl
const MV_DOFC = `uniform sampler2D uScene; uniform sampler2D uDepth; uniform vec2 uRes; uniform float uNear,uFar,uFocus,uAp,uMaxR; varying vec2 vUv;
float lz(vec2 uv){ float z=texture2D(uDepth,uv).x*2.-1.; return 2.*uNear*uFar/(uFar+uNear-z*(uFar-uNear)); }
float coc(float z){ return min(uAp*abs(z-uFocus)/z,uMaxR); }
float spread(vec2 uv,float zc,float cc){ vec2 px=1./uRes; float R=cc; for(int k=0;k<10;k++){ float a=float(k)*.6283+.3; vec2 u=uv+vec2(cos(a),sin(a))*uMaxR*(k<5?.45:.85)*px; float zs=lz(u); if(zs<zc) R=max(R,coc(zs)); } return R; }
float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }`
const MV_VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }'
const MV_DOFG = {
  uniforms: { uScene: { value: null }, uDepth: { value: null }, uRes: { value: null }, uNear: { value: 1 }, uFar: { value: 3000 }, uFocus: { value: 120 }, uAp: { value: 20 }, uMaxR: { value: 16 } },
  vertexShader: MV_VS,
  fragmentShader: MV_DOFC + `
void main(){
  vec2 px=1./uRes; float zc=lz(vUv), cc=coc(zc), R=spread(vUv,zc,cc);
  vec3 c0=min(texture2D(uScene,vUv).rgb,vec3(16.));
  if(R<.7){ gl_FragColor=vec4(c0,zc); return; }
  float w0=1./(1.+lum(c0)); vec3 acc=c0*w0; float ws=w0;
  float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2831;
  for(int i=0;i<TAPS;i++){ float fi=float(i)+.5, r=sqrt(fi/float(TAPS))*R, a=fi*2.39996323+j; vec2 uv=vUv+vec2(cos(a),sin(a))*r*px;
    float zs=lz(uv), cs=coc(zs); if(zs>zc) cs=min(cs,cc);
    vec3 col=min(texture2D(uScene,uv).rgb,vec3(16.));
    float w=clamp(cs-r+1.,0.,1.)/(1.+lum(col)); acc+=col*w; ws+=w; }
  gl_FragColor=vec4(acc/ws,zc);
}`
}
// 3x3 tent fill on the half-res result, depth-aware so sharp foreground never bleeds into it
const MV_FILL = {
  uniforms: { t: { value: null }, uH: { value: null } }, vertexShader: MV_VS,
  fragmentShader: `uniform sampler2D t; uniform vec2 uH; varying vec2 vUv;
void main(){ vec4 c=texture2D(t,vUv); vec3 acc=vec3(0.); float ws=0.;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec4 s=texture2D(t,vUv+vec2(float(x),float(y))/uH); float w=(2.-abs(float(x)))*(2.-abs(float(y)))*step(abs(s.a-c.a),c.a*.08+.05); acc+=s.rgb*w; ws+=w; }
  gl_FragColor=vec4(acc/max(ws,1e-3),c.a); }`
}
// full-res composite: sharp where the CoC is small, a depth-aware (bilateral) upsample of the blur elsewhere
const MV_DOF = {
  uniforms: { tDiffuse: { value: null }, uScene: { value: null }, uDepth: { value: null }, uDof: { value: null }, uRes: { value: null }, uH: { value: null }, uNear: { value: 1 }, uFar: { value: 3000 }, uFocus: { value: 120 }, uAp: { value: 20 }, uMaxR: { value: 16 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: MV_DOFC + `
uniform sampler2D uDof; uniform vec2 uH;
void main(){
  float zc=lz(vUv), cc=coc(zc), R=spread(vUv,zc,cc);
  vec3 sh=min(texture2D(uScene,vUv).rgb,vec3(16.));
  if(R<1.2){ gl_FragColor=vec4(sh,1.); return; }
  vec2 st=vUv*uH-.5, b=floor(st), f=fract(st); vec3 acc=vec3(0.); float ws=0.;
  for(int k=0;k<4;k++){ vec2 o=vec2(float(k-2*(k/2)),float(k/2)); vec4 s=texture2D(uDof,(b+o+.5)/uH);
    float bw=(o.x>.5?f.x:1.-f.x)*(o.y>.5?f.y:1.-f.y)+1e-3; float dw=1./(1e-3+abs(s.a-zc)/zc*30.); float w=bw*min(dw,1e3); acc+=s.rgb*w; ws+=w; }
  gl_FragColor=vec4(mix(sh,acc/ws,smoothstep(1.2,3.,R)),1.);
}`
}
const MV_GRADE = {
  uniforms: { tDiffuse: { value: null }, uT: { value: 0 }, uExp: { value: 1 }, uVig: { value: .6 }, uCA: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uT,uExp,uVig,uCA; varying vec2 vUv;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
vec3 toS(vec3 c){ return mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c)); }
void main(){
  vec2 d=vUv-.5; float r2=dot(d,d), ca=.005*r2*uCA;
  vec3 c=vec3(texture2D(tDiffuse,.5+d*(1.+ca)).r,texture2D(tDiffuse,vUv).g,texture2D(tDiffuse,.5+d*(1.-ca)).b);
  c=aces(c*uExp); c=mix(c,c*c*(3.-2.*c),.3);
  float l=dot(c,vec3(.2126,.7152,.0722));
  c=mix(c*vec3(.94,.98,1.06),c*vec3(1.05,1.,.9),smoothstep(.05,.6,l));
  c*=mix(1.,1.-smoothstep(.22,.98,length(d*vec2(1.15,1.))),uVig);
  c=toS(c);
  c+=(fract(sin(dot(gl_FragCoord.xy+fract(uT)*91.,vec2(12.9898,78.233)))*43758.5453)-.5)*.03;
  gl_FragColor=vec4(c,1.);
}`
}


/**
 * Build the Movement into the homepage stage rendered by HomeMovement.vue.
 * Binds only these [data-mv-el] children of the stage: cv, tip, callout, hint, fb, wind, lamp, run, flip.
 * @param {HTMLElement} root  the .mvu-stage element
 * @param {object} [opts]
 * @param {Promise<any>} [opts.three]  an import('./three-ns.js') already in flight
 * @param {{id:string,side?:string,callout?:string,part?:string}[]} [opts.stops]  the take, in order (side: the panel side, 'left' | 'right' | other)
 * @param {number|string} [opts.start]  the stop the page opened on (index or id); anything past the first skips the intro
 * @param {()=>void} [opts.onReady]
 * @param {(kind:string)=>void} [opts.onFail]
 * @param {(stop:string, extra?:{row:number})=>void} [opts.onPick]  a part (or a service-card row) was clicked
 * @param {(d:number)=>void} [opts.onStep]  arrow or J/K inside the stage
 * @param {(on:boolean)=>void} [opts.onExplore]  explore mode began or ended
 * @param {(name:'brake'|'wind', on:boolean)=>void} [opts.onInstrument]  the scene changed an instrument (a key, the HUD, auto-release)
 * @param {(x:number, y:number, w:number, h:number)=>boolean} [opts.covered]  whether a box (stage px) lies under the page's
 *   article (a panel or a title card); the callout never sits on one, so it never points at a part the reader can't see
 */
export function createMovement(root, opts = {}) {
  // the canvas lives in the stage (root); the callout, tooltip, note and HUD controls can live in a layer of their own
  // (opts.ui) that sits over the page's article, so a passing panel never covers them
  const ui = opts.ui || root, inUI = el => !!(el && (root.contains(el) || ui.contains(el)))
  const q = n => (n === 'cv' ? root : ui).querySelector(`[data-mv-el="${n}"]`) || root.querySelector(`[data-mv-el="${n}"]`) || document.createElement(n === 'cv' ? 'canvas' : 'div')
  const E = { cv: q('cv'), tip: q('tip'), callout: q('callout'), hint: q('hint'), fb: q('fb'), wind: q('wind'), lamp: q('lamp'), run: q('run'), flip: q('flip') }
  const mm = s => !!(window.matchMedia && window.matchMedia(s).matches)
  const RM = mm('(prefers-reduced-motion: reduce)')
  const MV_TOUCH = mm('(hover:none),(pointer:coarse)')
  // ?plates: the fallback-plate capture, so no intro and no in-world labels
  const PLATES = (() => { try { return new URLSearchParams(location.search).has('plates') } catch (_) { return false } })()
  // the take: stop ids in order with their panel side, callout label and part
  const STOPS = (opts.stops && opts.stops.length ? opts.stops : Object.keys(MV_CAM).map(id => ({ id }))).map(s => ({ id: s.id, side: s.side, callout: s.callout || '', part: s.part || null }))
  const NS = STOPS.length, SIDX = {}; STOPS.forEach((s, i) => { SIDX[s.id] = i })
  const stopIdx = v => typeof v === 'number' ? clamp(Math.round(v), 0, NS - 1) : (v != null && SIDX[String(v).replace(/^#/, '')] !== undefined ? SIDX[String(v).replace(/^#/, '')] : -1)
  const START = Math.max(0, stopIdx(opts.start))
  const fire = (fn, ...a) => { if (typeof opts[fn] === 'function') { try { opts[fn](...a) } catch (err) { console.error('[movement]', err) } } }
  const covered = typeof opts.covered === 'function' ? (x, y, w, h) => { try { return !!opts.covered(x, y, w, h) } catch (_) { return false } } : null
  // Fill rate is what limits this scene (the DOF gather, bloom and grade all run per pixel), so the backing store is held to a
  // pixel budget on top of the 1.5 pixel-ratio cap: about 3 MP holds 60 fps on an M3 at 2560 x 1440 at 2x, where 1.5x of the full
  // hero (8 MP) ran at 27 fps. `opts.render` lets the scratch poster renders raise both and widen the home shot; the site never sets it.
  const CAP = Object.assign({ dpr: 1.5, budget: 3e6, fit: 1 }, opts.render || {})
  const ac = new AbortController(), sig = { signal: ac.signal }
  const on = (el, type, fn, o) => el.addEventListener(type, fn, Object.assign({}, sig, o || {}))
  const timers = new Set(), later = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); fn() }, ms); timers.add(id); return id }
  const unlater = id => { if (id) { clearTimeout(id); timers.delete(id) } }
  let disposed = false, inView = false, io = null, ro = null, mo = null, rt = 0
  const isField = t => !!(t && t.closest && t.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]'))
  // the callout: a reticle and a mono label, placed on the held stop's focus point (filled here when the page leaves it empty)
  if (!E.callout.children.length) E.callout.innerHTML = `${RETICLE}<span></span>`
  const calloutLabel = E.callout.querySelector('span') || E.callout.appendChild(document.createElement('span'))

  let failed = false
  const fail = (kind, err) => {
    if (disposed || failed) return; failed = true
    if (err) console.error('[movement]', err)
    if (mv.explore) { mv.explore = false; fire('onExplore', false) }
    mv.dead = true; mv.sync()
    E.fb.textContent = MV_NOTE[kind] || MV_NOTE.load; E.fb.hidden = false
    E.tip.hidden = true; mv.showCallout(false)
    root.classList.remove('mvh-live', 'mvh-shown', 'mvh-exploring'); root.classList.add('mvh-dead')
    mv.cvMode()
    if (mv.r) mv.teardown()
    fire('onFail', kind)
  }

  // ------------------------------------------------------------------ the experience (Exp contract: init, resize, frame, kick, sync, motionOK)
  const mv = {
    el: root, cv: E.cv, active: true, vis: false, inited: false, running: false, raf: 0, kraf: 0, last: 0, kq: false,
    // tour state, kept across a lost-context rebuild. P is the place in the take: P in [2k, 2k+1] holds at stop k with detail
    // progress q = P - 2k, and P in [2k+1, 2k+2] travels from k to k+1, so the whole take is one continuous number to smooth.
    P: 2 * START, Pt: 2 * START, ti: START, ts: 1, explore: false, blend: null, offY: 0, offP: 0, offRel: false, brakeK: 0, brakeStop: -1, lens: null,
    motionOK() { return performance.now() < (this.runUntil || 0) },
    init() {
      const T = this.T = THREE
      this.r = x3r(this.cv); this.r.toneMapping = T.NoToneMapping; this.r.outputEncoding = T.LinearEncoding
      this.r.shadowMap.enabled = true; this.r.shadowMap.type = T.PCFSoftShadowMap; this.r.shadowMap.autoUpdate = false
      this.sc = new T.Scene(); this.r.setClearColor(new T.Color(.006, .005, .004), 1)
      this.cam = new T.PerspectiveCamera(30, 1, .5, 4000)
      this.mats = []; this.partMats = {}; this.prox = []; this.ndc = new T.Vector2(-9, -9); this.ray = new T.Raycaster(); this.ray.layers.set(2)
      this.cur = { yaw: 0, pitch: .5, dist: 120, t: new T.Vector3(0, 24, 0) }; this.goal = { yaw: 0, pitch: .5, dist: 120, t: new T.Vector3(0, 24, 0) }
      this.minD = 9; this.maxD = 82; this.fz = 82; this.fc = 0; this.run = 0; this.wind = .62; this.teeth = 0; this.clickT = 1; this.flip = 0; this.flipT = 0; this.flipA = null
      this.lamp = 1; this.lampT = 1; this.lume = 0; this.lumeT0 = -1e9; this.hack = 0; this.hackK = 0; this.hov = null; this.winding = false; this.windAcc = 0; this.judder = 0
      this.blend = null; this.fly = null; this.lock = null; this.tapP = null; this.sweeps = []; this.swOn = new Set(); this.busyT = -1e9; this.idle = false; this.fzSnap = true
      this.vx = 0; this.vy = 0; this.apF = 1; this.apNow = 1; this.lampW = 0; this.hk = null; this.hp = null; this.arrK = -1; this.coK = -1; this.coOn = null; this.ffN = -1; this.resR = null
      if (RM) this.Pt = Math.round(this.Pt); this.P = this.Pt
      // Orange County seconds-of-day as an offset from the wall clock, so sleep or a frozen performance clock never drifts the hands
      const oc = ocParts(); this.ocOff = oc.h * 3600 + oc.m * 60 + oc.s - Math.floor(Date.now() / 1000)
      try { if (sunPos(Date.now()).alt < 0) this.lume = .55 } catch (_) { }
      this.lumeBase = this.lume; this.small = Math.min(window.innerWidth || 1440, (this.cv.getBoundingClientRect().width || 1440)) < 600
      // init runs again after a lost context comes back, so the input listeners (on this long-lived object) are bound only once
      this.shown = false; this.qs = 1; this.pf = { a: [], skip: 45 }
      if (!this.bound) { this.bound = true; this.bind() }
      // build at once with whatever fonts are ready (first frame is never blank), then redraw the text textures when the fonts land
      // (check() is also true for a family that was never declared, so it only counts once each family has a loaded face)
      let fontsIn = false
      try {
        const fam = new Set(); document.fonts.forEach(ff => { if (ff.status === 'loaded') fam.add(ff.family.replace(/["']/g, '')) })
        fontsIn = ['Inter Tight', 'IBM Plex Mono', 'Cormorant Garamond'].every(f => fam.has(f)) && MV_FONTS.every(f => document.fonts.check(f))
      } catch (_) { }
      this.build(); this.built = true; this.resize(); this.warm()
      const redo = () => { if (this.built && !this.dead) this.texText() }
      if (!fontsIn) this.fonts(redo)
    },
    warm() {
      const dv = this.dialG.visible; this.dialG.visible = true
      try { this.r.compile(this.sc, this.cam) } catch (_) { }
      this.dialG.visible = dv
      if (typeof this.r.initTexture === 'function') {
        const seen = new Set()
        this.sc.traverse(o => { for (const m of [].concat(o.material || [])) for (const k of ['map', 'roughnessMap', 'normalMap', 'emissiveMap']) { const t = m && m[k]; if (t && t.isTexture && !seen.has(t)) { seen.add(t); try { this.r.initTexture(t) } catch (_) { } } } })
        for (const t of [this.engTex]) if (t && !seen.has(t)) { try { this.r.initTexture(t) } catch (_) { } }
      }
    },
    // wait for the three families the canvases draw with; redraw once they are in (and again if they land after the timeout)
    fonts(fn) {
      const f = MV_FONTS
      let fired = false; const go = () => { if (!fired) { fired = true; fn() } }
      if (document.fonts && document.fonts.load) {
        const all = Promise.all(f.map(x => document.fonts.load(x))); all.then(() => { if (fired) fn(); else go() }, go)
        later(go, 2500)
      } else go()
    },
    // ------------------------------------------------------------------ materials
    M(fin, o) {
      const T = this.T; o = o || {}; const m = new T.MeshPhysicalMaterial(Object.assign({ color: mv_lc(o.color || '#ffffff'), metalness: 1, roughness: .3, envMapIntensity: 1 }, o.p || {}))
      m.defines = Object.assign({}, m.defines, { MV_FIN: fin })
      m.userData.u = { uSw: { value: new T.Vector4(0, 0, o.R || 10, o.polish === undefined ? 1 : o.polish) }, uEng: { value: o.eng || this.blank }, uEngX: { value: new T.Vector4(...(o.engX || [0, 0, 1, 0])) }, uF: { value: new T.Vector4(...(o.f || [1, 0, 1, 0])) } }
      m.userData.env = m.envMapIntensity; m.onBeforeCompile = mv_obc; this.mats.push(m)
      if (o.part) { (this.partMats[o.part] = this.partMats[o.part] || []).push(m) } return m
    },
    S(c, o) { const m = new this.T.MeshStandardMaterial(Object.assign({ color: mv_lc(c), roughness: .6, metalness: 0 }, o || {})); m.userData.env = m.envMapIntensity; this.mats.push(m); return m },
    mesh(g, m, par, o) { const T = this.T, x = new T.Mesh(g, m); o = o || {}; x.castShadow = !!o.cast; x.receiveShadow = o.recv !== false; (par || this.mvG).add(x); return x },
    addProx(g, key, par, m) { const T = this.T, x = new T.Mesh(g, this.proxM); if (m) x.applyMatrix4(m); x.layers.set(2); x.userData.part = key; (par || this.mvG).add(x); this.prox.push(x); return x },
    // ------------------------------------------------------------------ canvases
    // one alpha-only atlas holds all four engravings (1024 px quadrants)
    engAtlas() {
      const T = this.T, P = MV_PT, Q = 1024, [c, x] = mkc(2048, 2048); x.fillStyle = '#000'; x.textAlign = 'center'; x.textBaseline = 'middle'
      const quad = (q, draw) => { x.save(); x.beginPath(); x.rect((q % 2) * Q, Math.floor(q / 2) * Q, Q, Q); x.clip(); x.translate((q % 2) * Q, Math.floor(q / 2) * Q); draw(x, Q); x.restore() }
      quad(0, (x, S) => { const k = S / 14; x.font = `600 ${.44 * k}px "Cormorant Garamond", serif`; mv_arcText(x, 'ERIC ULDALL · ORANGE COUNTY · SINCE 1997', S / 2, S / 2, 5.3 * k, 95 * Math.PI / 180, false, 1.05) })
      quad(1, (x, S) => { const k = S / 22, la = Math.atan2(13.9 - P.F[1], 3.6 - P.F[0]), cx = P.F[0] + Math.cos(la) * 2.5, cy = P.F[1] + Math.sin(la) * 2.5; x.font = `600 ${.42 * k}px "Cormorant Garamond", serif`; x.save(); x.translate(S / 2 + cx * k, S / 2 - (cy - 7) * k); x.rotate(-la); x.fillText('17 JEWELS', 0, 0); x.restore() })
      const cockC = this.cockC, ang = Math.atan2(P.L[1] - P.K[1], P.L[0] - P.K[0])
      quad(2, (x, S) => {
        const k = S / 11, X = v => S / 2 + (v - cockC[0]) * k, Y = v => S / 2 - (v - cockC[1]) * k; const nx = -Math.sin(ang), ny = Math.cos(ang)
        x.font = `600 ${.42 * k}px "Cormorant Garamond", serif`; const mx = (P.L[0] + P.K[0]) / 2 + nx * 1.02, my = (P.L[1] + P.K[1]) / 2 + ny * 1.02; x.save(); x.translate(X(mx), Y(my)); x.rotate(-ang); x.fillText('FROZEN CROW · EST. 2019', 0, 0); x.restore()
        const sa = ang + Math.PI; x.lineWidth = .035 * k; x.strokeStyle = '#000'
        // the regulator scale sits on the arm's centre line, narrow enough that it and its + and − stay clear of the
        // engraving, which runs along the arm beside it
        for (let i = -4; i <= 4; i++) { const a = sa + i * .03, r0 = 4.3, r1 = i % 2 ? 4.52 : 4.68; x.beginPath(); x.moveTo(X(P.L[0] + Math.cos(a) * r0), Y(P.L[1] + Math.sin(a) * r0)); x.lineTo(X(P.L[0] + Math.cos(a) * r1), Y(P.L[1] + Math.sin(a) * r1)); x.stroke() }
        x.font = `700 ${.36 * k}px "Inter Tight", sans-serif`; const pa = sa - .145, ma = sa + .145; x.fillText('+', X(P.L[0] + Math.cos(pa) * 4.5), Y(P.L[1] + Math.sin(pa) * 4.5)); x.fillText('−', X(P.L[0] + Math.cos(ma) * 4.5), Y(P.L[1] + Math.sin(ma) * 4.5))
        // micro text beside the stud, clear of the regulator index: Optimus, mounted on the Frozen Crow bridge (legible at the stud macro)
        x.font = `600 ${.26 * k}px "Inter Tight", sans-serif`; mv_arcText(x, 'OPTIMUS', X(P.L[0]), Y(P.L[1]), 1.78 * k, -(ang) + .95, true, 1.15)
      })
      quad(3, (x, S) => { const k = S / 44; x.font = `500 ${.78 * k}px "Inter Tight", sans-serif`; mv_arcText(x, `${CONTACT.email} · ${host(CONTACT.github)}`, S / 2, S / 2, 19.12 * k, Math.PI / 2, false, 1.08) })
      const t = new T.CanvasTexture(c); t.format = T.AlphaFormat; t.anisotropy = 8; return this.free(t)
    },
    // drop the source canvas once the texture is on the GPU
    free(t) { t.onUpdate = () => { const i = t.image; if (i && i.width) t.image = { width: i.width, height: i.height }; t.onUpdate = null }; return t },
    // (re)draw every texture that carries text; runs at build and again once the web fonts are ready
    texText() {
      const old = [this.engTex, this.paperT, this.dialT]
      this.engTex = this.engAtlas(); this.paperT = this.paperTex(); this.dialT = this.dialTex()
      for (const m of this.engMats) m.userData.u.uEng.value = this.engTex
      if (this.paperM) { this.paperM.map = this.paperT; this.paperM.needsUpdate = true }
      if (this.dialM) { this.dialM.map = this.dialT; this.dialM.needsUpdate = true }
      this.drawDate(true)
      for (const t of old) if (t) t.dispose(); this.kick()
    },
    // the day-date disc behind the 3 o'clock window: today's Orange County weekday and day on a paper ground (kept, so it can redraw at midnight)
    dateTex() {
      const [c, x] = mkc(512, 256); this.dateC = x; this.dateS = ''; const t = x3t(c); t.anisotropy = 4; this.drawDate(true, t); return t
    },
    drawDate(force, tex) {
      const x = this.dateC, t = tex || this.dateT; if (!x || !t) return
      const s = ocDate() || this.dateS; if (!force && s === this.dateS) return; this.dateS = s
      x.fillStyle = '#f3eee2'; x.fillRect(0, 0, 512, 256)
      // the window's own edge throws a soft shadow onto the disc at the top
      const g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, 'rgba(40,32,20,.28)'); g.addColorStop(.16, 'rgba(40,32,20,0)'); g.addColorStop(.88, 'rgba(40,32,20,0)'); g.addColorStop(1, 'rgba(40,32,20,.12)'); x.fillStyle = g; x.fillRect(0, 0, 512, 256)
      x.fillStyle = '#16130f'; x.textAlign = 'center'; x.textBaseline = 'middle'; let f = 112; x.font = `500 ${f}px "IBM Plex Mono", monospace`
      while (f > 50 && x.measureText(s).width > 380) { f -= 4; x.font = `500 ${f}px "IBM Plex Mono", monospace` }
      x.fillText(s, 256, 134); t.needsUpdate = true; this.kick()
    },
    benchTex() {
      const N = 512, [c, x] = mkc(N, N); const img = x.createImageData(N, N), d = img.data
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const n = fbm(i / 19, j / 19) * .55 + vnoise(i / 1.6, j / 1.6) * .3 + hash2(i, j) * .15; const k = (j * N + i) * 4; d[k] = 93 * (.84 + n * .32); d[k + 1] = 107 * (.84 + n * .32); d[k + 2] = 99 * (.84 + n * .32); d[k + 3] = 255 }
      x.putImageData(img, 0, 0)
      for (let s = 0; s < 450; s++) { const r = Math.random(); x.fillStyle = r < .7 ? `rgba(220,214,196,${rnd(.15, .5)})` : `rgba(30,30,26,${rnd(.2, .5)})`; x.beginPath(); x.arc(rnd(0, N), rnd(0, N), rnd(.3, 1.1), 0, 7); x.fill() }
      x.strokeStyle = 'rgba(230,225,210,.25)'; x.lineWidth = .7; for (let s = 0; s < 20; s++) { const px = rnd(0, N), py = rnd(0, N), a = rnd(0, 7), l = rnd(3, 9); x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke() }
      return this.free(x3t(c, [2, 2]))
    },
    woodTex() {
      const [c, x] = mkc(512, 256); const img = x.createImageData(512, 256), d = img.data
      for (let j = 0; j < 256; j++) for (let i = 0; i < 512; i++) { const g = fbm(i / 90, j / 4.5) * 1.4, w = .5 + .5 * Math.sin(j / 2.5 + g * 7); const n = .62 + w * .25 + hash2(i, j) * .08; const k = (j * 512 + i) * 4; d[k] = 58 * n; d[k + 1] = 38 * n; d[k + 2] = 25 * n; d[k + 3] = 255 }
      x.putImageData(img, 0, 0); return this.free(x3t(c, [2, 1]))
    },
    paperTex() {
      const N = this.small ? 1024 : 2048, [c, x] = mkc(N, N); x.scale(N / 2048, N / 2048)
      // service card: 0..2048 x 0..1024
      x.fillStyle = '#efe7d4'; x.fillRect(0, 0, 2048, 1024); for (let s = 0; s < 5000; s++) { x.fillStyle = `rgba(120,100,70,${rnd(0, .06)})`; x.fillRect(rnd(0, 2048), rnd(0, 1024), rnd(1, 3), rnd(1, 3)) }
      x.fillStyle = '#8a2f2a'; x.fillRect(0, 0, 2048, 16)
      x.fillStyle = '#1d1b18'; x.font = '600 64px "Cormorant Garamond", serif'; x.textBaseline = 'alphabetic'; x.fillText('SERVICE RECORD', 70, 104)
      x.font = '500 30px "IBM Plex Mono", monospace'; x.fillStyle = '#4a443b'; x.fillText('MOVEMENT EU-1997 · HAND WOUND · 17 JEWELS · OWNER ERIC ULDALL', 72, 154)
      x.fillText('DATE', 72, 222); x.fillText('SERVICE LINE', 250, 222); x.fillText('INITIALS', 1840, 222)
      x.strokeStyle = '#8f8576'; x.lineWidth = 2; x.beginPath(); x.moveTo(60, 236); x.lineTo(1990, 236); x.stroke()
      // the ten service lines, the same ones the history panel lists (74 px rows from y 250; the click test in clickPart uses the same grid)
      MILES.slice(0, 10).forEach((m, i) => {
        const y = 250 + i * 74; x.strokeStyle = 'rgba(120,110,95,.45)'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(60, y + 74); x.lineTo(1990, y + 74); x.stroke()
        x.fillStyle = '#1f1c18'; x.font = '600 34px "IBM Plex Mono", monospace'; x.fillText(String(m.y || ''), 72, y + 48)
        const tt = String(m.t || ''); x.font = '600 34px "Inter Tight", sans-serif'; x.fillText(tt, 250, y + 48)
        const tw = x.measureText(tt).width; x.font = '400 27px "Inter Tight", sans-serif'; x.fillStyle = '#4a443b'; let s = String(m.x || ''); const room = 1540 - tw
        if (x.measureText(s).width > room) { s = s.replace(/[.\s]+$/, ''); while (x.measureText(s + '…').width > room && s.indexOf(' ') > 0) s = s.slice(0, s.lastIndexOf(' ')).replace(/[,;·\s]+$/, ''); s += '…' }
        x.fillText(s, 250 + tw + 24, y + 48)
        x.fillStyle = '#2c3e8c'; x.font = 'italic 600 46px "Cormorant Garamond", "Caveat", cursive'; x.fillText('E.U.', 1860, y + 52)
      })
      x.save(); x.translate(1700, 150); x.rotate(-.12); x.strokeStyle = 'rgba(150,40,36,.75)'; x.lineWidth = 5; x.strokeRect(-150, -52, 300, 92); x.fillStyle = 'rgba(150,40,36,.75)'; x.font = '700 38px "IBM Plex Mono", monospace'; x.textAlign = 'center'; x.fillText('IN SERVICE', 0, 8); x.restore(); x.textAlign = 'left'
      // certificate panels: left 0..1024, right 1024..2048, rows 1024..2048
      for (const ox of [0, 1024]) {
        x.fillStyle = '#f4efe2'; x.fillRect(ox, 1024, 1024, 1024); for (let s = 0; s < 1500; s++) { x.fillStyle = `rgba(120,100,70,${rnd(0, .05)})`; x.fillRect(ox + rnd(0, 1024), 1024 + rnd(0, 1024), 2, 2) }
        x.strokeStyle = '#8c6d3a'; x.lineWidth = 6; x.strokeRect(ox + 36, 1060, 952, 952); x.lineWidth = 2; x.strokeRect(ox + 52, 1076, 920, 920)
      }
      x.textAlign = 'center'; x.fillStyle = '#2a2418'; x.font = '600 74px "Cormorant Garamond", serif'; x.fillText('Certificate', 512, 1250); x.font = '500 46px "Cormorant Garamond", serif'; x.fillText('of performance', 512, 1312)
      x.font = '500 26px "IBM Plex Mono", monospace'; x.fillStyle = '#5b513f'; x.fillText('MOVEMENT EU-1997 · ORANGE COUNTY, CA', 512, 1400); x.fillText('ISSUED TO ERIC ULDALL', 512, 1446)
      x.fillStyle = '#8a2f2a'; x.beginPath(); x.arc(512, 1700, 120, 0, 7); x.fill(); x.fillStyle = '#f4e7d6'; x.font = '600 30px "Cormorant Garamond", serif'; x.fillText('TESTED', 512, 1690); x.fillText('SINCE 1997', 512, 1730)
      // right leaf: the agency's one line (the same line as the Results panel, no figures), between gilt rules, and whose it is
      {
        const R = MV_RESULTS || {}, title = String(R.title || 'Results'), line = String(R.line || ''), L = 1110, Rt = 1940, Wd = Rt - L
        x.textAlign = 'left'; x.fillStyle = '#2a2418'; x.font = '600 40px "Cormorant Garamond", serif'; x.fillText(title, L, 1150)
        x.strokeStyle = 'rgba(140,109,58,.55)'; x.lineWidth = 2; x.beginPath(); x.moveTo(L, 1196); x.lineTo(Rt, 1196); x.stroke()
        // the line in the serif italic, wrapped to the leaf and set as large as two lines allow (three only if two never fit)
        let f = 92, rows = []
        const wrap = () => { const out = []; let cur = ''; for (const w of line.split(/\s+/).filter(Boolean)) { const t = cur ? cur + ' ' + w : w; if (cur && x.measureText(t).width > Wd) { out.push(cur); cur = w } else cur = t } if (cur) out.push(cur); return out }
        for (let lim = 2; lim <= 3 && !(rows.length && rows.length <= lim); lim++) for (f = 92; f >= 48; f -= 4) { x.font = `italic 500 ${f}px "Cormorant Garamond", serif`; rows = wrap(); if (rows.length <= lim) break }
        const lh = f * 1.18, y0 = 1500 - (rows.length - 1) * lh / 2 + f * .32
        x.fillStyle = '#2a2418'; rows.forEach((r, i) => x.fillText(r, L, y0 + i * lh))
        x.strokeStyle = 'rgba(140,109,58,.55)'; x.lineWidth = 2; x.beginPath(); x.moveTo(L, 1818); x.lineTo(Rt, 1818); x.stroke(); x.lineWidth = 1; x.beginPath(); x.moveTo(L, 1826); x.lineTo(Rt, 1826); x.stroke()
        x.font = '500 26px "IBM Plex Mono", monospace'; x.fillStyle = '#4a443b'; x.fillText(String(RESULTS_FOOT || '').toUpperCase(), L, 1870)
      }
      return this.free(x3t(c))
    },
    dialTex() {
      const N = this.small ? 1024 : 2048, [c, x] = mkc(N, N); x.scale(N / 2048, N / 2048); const S = 2048 / 36.4, Y = v => 1024 + v * S // local mm -> canvas (x right, -y up)
      const g = x.createRadialGradient(1024, 1024, 40, 1024, 1024, 1024); g.addColorStop(0, '#26407e'); g.addColorStop(.7, '#152a5c'); g.addColorStop(1, '#0b1634'); x.fillStyle = g; x.fillRect(0, 0, 2048, 2048)
      x.strokeStyle = 'rgba(225,232,245,.85)'; x.fillStyle = 'rgba(225,232,245,.9)'
      for (let i = 0; i < 60; i++) { const a = i / 60 * Math.PI * 2, sx = Math.sin(a), cy = -Math.cos(a), r0 = 16.55, r1 = i % 5 ? 16.95 : 17.15; x.lineWidth = i % 5 ? 3 : 6; x.beginPath(); x.moveTo(1024 + sx * r0 * S, 1024 + cy * r0 * S); x.lineTo(1024 + sx * r1 * S, 1024 + cy * r1 * S); x.stroke() }
      // small seconds at 6 (local +y is down on the dial canvas)
      const sx = 1024, sy = 1024 + 8.2 * S; x.lineWidth = 3; x.strokeStyle = 'rgba(225,232,245,.8)'; x.beginPath(); x.arc(sx, sy, 4.3 * S, 0, 7); x.stroke()
      const sg = x.createRadialGradient(sx, sy, 0, sx, sy, 4.3 * S); sg.addColorStop(0, '#10204a'); sg.addColorStop(1, '#16295a'); x.fillStyle = sg; x.beginPath(); x.arc(sx, sy, 4.25 * S, 0, 7); x.fill()
      for (let i = 0; i < 60; i++) { const a = i / 60 * Math.PI * 2, r0 = 3.55, r1 = i % 5 ? 3.9 : 4.05; x.lineWidth = i % 5 ? 2 : 4; x.strokeStyle = 'rgba(225,232,245,.85)'; x.beginPath(); x.moveTo(sx + Math.sin(a) * r0 * S, sy - Math.cos(a) * r0 * S); x.lineTo(sx + Math.sin(a) * r1 * S, sy - Math.cos(a) * r1 * S); x.stroke() }
      x.fillStyle = 'rgba(225,232,245,.9)'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '600 40px "Inter Tight", sans-serif';
      [10, 20, 30, 40, 50, 60].forEach(n => { const a = n / 60 * Math.PI * 2; x.fillText(String(n), sx + Math.sin(a) * 2.85 * S, sy - Math.cos(a) * 2.85 * S) })
      x.font = '600 74px "Cormorant Garamond", serif'; x.fillStyle = '#e9eef8'; x.fillText('ERIC ULDALL', 1024, Y(-5.6))
      x.font = '500 30px "IBM Plex Mono", monospace'; x.fillStyle = 'rgba(225,232,245,.75)'; x.fillText('ORANGE COUNTY · CA', 1024, Y(-3.7))
      x.font = '500 26px "IBM Plex Mono", monospace'; x.fillText('HAND WOUND · 17 JEWELS', 1024, Y(2.7))
      // aperture frame print
      x.strokeStyle = 'rgba(225,232,245,.5)'; x.lineWidth = 3; x.beginPath(); x.arc(1024, 1024, 12.75 * S, -Math.PI / 2 - .46, -Math.PI / 2 + .46); x.stroke(); x.beginPath(); x.arc(1024, 1024, 8.65 * S, -Math.PI / 2 - .42, -Math.PI / 2 + .42); x.stroke()
      // power reserve at 9: an opaline sub-register fanned toward the centre (so the blued hand reads against it), a hairline
      // scale printed on it in the dial's navy with 1, ½ and 0 at the full, half and empty marks, and RESERVE set like the
      // rest of the dial's print (Plex Mono 500 at the size of HAND WOUND · 17 JEWELS)
      {
        const px = 1024 - 11.2 * S, py = 1024, a0 = -RES_A - .15, a1 = RES_A + .15, r0 = 2.55 * S, r1 = 4.62 * S, ink = '#13204a'
        const rg = x.createRadialGradient(px, py, r0, px, py, r1); rg.addColorStop(0, '#bfc5cf'); rg.addColorStop(.5, '#dfe3ea'); rg.addColorStop(1, '#c6cbd5')
        x.save(); x.beginPath(); x.arc(px, py, r1, a0, a1); x.arc(px, py, r0, a1, a0, true); x.closePath(); x.fillStyle = rg; x.fill(); x.clip()
        // opaline: a fine, even grain
        for (let i = 0; i < 1400; i++) { const a = rnd(a0, a1), rr = rnd(r0, r1); x.fillStyle = Math.random() < .5 ? 'rgba(255,255,255,.07)' : 'rgba(40,50,80,.05)'; x.fillRect(px + Math.cos(a) * rr, py + Math.sin(a) * rr, 2, 2) }
        x.restore()
        // a polished rim: a dark hairline outside, a bright one inside
        x.beginPath(); x.arc(px, py, r1, a0, a1); x.arc(px, py, r0, a1, a0, true); x.closePath(); x.strokeStyle = 'rgba(8,14,36,.8)'; x.lineWidth = 3; x.stroke()
        x.beginPath(); x.arc(px, py, r1 - 3, a0 + .004, a1 - .004); x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 1.5; x.stroke()
        x.strokeStyle = ink; x.lineWidth = 1.4; x.beginPath(); x.arc(px, py, 3.25 * S, -RES_A, RES_A); x.stroke()
        for (let i = 0; i <= 20; i++) { const a = -RES_A + i * RES_A / 10, major = i % 5 === 0, rB = (major ? 3.98 : 3.64) * S; x.lineWidth = major ? 2.6 : 1.3; x.beginPath(); x.moveTo(px + Math.cos(a) * 3.25 * S, py + Math.sin(a) * 3.25 * S); x.lineTo(px + Math.cos(a) * rB, py + Math.sin(a) * rB); x.stroke() }
        x.fillStyle = ink; x.font = '600 23px "Inter Tight", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'
        const mk = (t, a) => x.fillText(t, px + Math.cos(a) * 4.3 * S, py + Math.sin(a) * 4.3 * S); mk('1', -RES_A); mk('½', 0); mk('0', RES_A)
        x.fillStyle = 'rgba(225,232,245,.75)'; x.font = '500 26px "IBM Plex Mono", monospace'; try { x.letterSpacing = '2px' } catch (_) { }
        x.fillText('RESERVE', px - .1 * S, Y(1.62)); try { x.letterSpacing = '0px' } catch (_) { }
      }
      return this.free(x3t(c))
    },
    seaTex() {
      const N = this.small ? 1024 : 2048, [c, x] = mkc(N, N); x.scale(N / 2048, N / 2048); const S = 2048 / 27, cx = 1024, cy = 1024
      const g = x.createRadialGradient(cx, cy, 0, cx, cy, 1024); g.addColorStop(0, '#02141f'); g.addColorStop(.6, '#06405a'); g.addColorStop(.86, '#0f7a8c'); g.addColorStop(1, '#3fc2c8'); x.fillStyle = g; x.fillRect(0, 0, 2048, 2048)
      x.globalAlpha = .18; x.fillStyle = '#bff7ff'; for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2 + rnd(-.05, .05); x.beginPath(); x.moveTo(cx + Math.cos(a) * 13.4 * S, cy + Math.sin(a) * 13.4 * S); x.lineTo(cx + Math.cos(a + .03) * 8 * S, cy + Math.sin(a + .03) * 8 * S); x.lineTo(cx + Math.cos(a + .06) * 13.4 * S, cy + Math.sin(a + .06) * 13.4 * S); x.fill() } x.globalAlpha = 1
      const at = (a, r, fn) => { x.save(); x.translate(cx + Math.cos(a) * r * S, cy + Math.sin(a) * r * S); x.rotate(a + Math.PI / 2); fn(); x.restore() }
      const fish = (col, s, flip) => { x.scale(flip ? -s : s, s); x.fillStyle = col; x.beginPath(); x.ellipse(0, 0, 40, 18, 0, 0, 7); x.fill(); x.beginPath(); x.moveTo(-34, 0); x.lineTo(-62, -18); x.lineTo(-62, 18); x.fill(); x.fillStyle = '#062030'; x.beginPath(); x.arc(22, -4, 4, 0, 7); x.fill() }
      // a spearfisher: wetsuit, tank, long fins, mask with a glint, spear gun and line
      const diver = () => {
        x.save(); x.scale(1.7, 1.7); x.rotate(-.12); const ink = '#0a1820'
        x.fillStyle = '#b9c6cc'; x.beginPath(); x.ellipse(-8, -17, 34, 7, 0, 0, 7); x.fill(); x.fillStyle = '#6d7b82'; x.fillRect(22, -22, 8, 10)
        x.fillStyle = ink; x.beginPath(); x.ellipse(0, 0, 62, 15, 0, 0, 7); x.fill(); x.beginPath(); x.arc(70, -4, 14, 0, 7); x.fill()
        x.beginPath(); x.moveTo(-50, -4); x.lineTo(-96, -12); x.lineTo(-96, -3); x.lineTo(-50, 8); x.fill(); x.beginPath(); x.moveTo(-50, 4); x.lineTo(-94, 14); x.lineTo(-92, 22); x.lineTo(-48, 12); x.fill()
        x.fillStyle = '#ffd23f'; x.beginPath(); x.moveTo(-94, -14); x.lineTo(-150, -34); x.lineTo(-146, -8); x.lineTo(-96, -2); x.fill(); x.beginPath(); x.moveTo(-92, 12); x.lineTo(-146, 22); x.lineTo(-138, 44); x.lineTo(-90, 22); x.fill()
        x.fillStyle = '#ffd23f'; x.fillRect(66, -14, 18, 12); x.fillStyle = '#bfefff'; x.fillRect(70, -12, 10, 8); x.fillStyle = '#fff'; x.fillRect(72, -12, 3, 3)
        x.strokeStyle = ink; x.lineWidth = 7; x.lineCap = 'round'; x.beginPath(); x.moveTo(40, 6); x.lineTo(96, 14); x.stroke()
        x.lineWidth = 4; x.beginPath(); x.moveTo(84, 12); x.lineTo(170, 24); x.stroke(); x.strokeStyle = 'rgba(220,245,255,.55)'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(170, 24); x.quadraticCurveTo(120, 50, 60, 16); x.stroke()
        x.restore(); for (let b = 0; b < 5; b++) { x.fillStyle = 'rgba(220,250,255,.6)'; x.beginPath(); x.arc(150 + b * 8, -40 - b * 30, 5 + b, 0, 7); x.fill() }
      }
      const band = [[0, diver], [.55, () => fish('#ff8a3d', 1.1)], [.82, () => fish('#ffd23f', .8, 1)], [1.15, () => fish('#3ddc97', 1.3)], [1.5, () => fish('#ff3d8b', .9, 1)], [2.1, diver], [2.65, () => fish('#4cc9f0', 1.2)], [2.95, () => fish('#ffd23f', 1)], [3.3, () => fish('#ff8a3d', .8, 1)], [3.65, () => fish('#b98cff', 1.1)], [4.2, diver], [4.75, () => fish('#3ddc97', .9, 1)], [5.05, () => fish('#ff3d8b', 1)], [5.4, () => fish('#4cc9f0', .9, 1)], [5.75, () => fish('#ffd23f', 1.1)]]
      band.forEach(([a, fn], i) => at(a, fn === diver ? 10.7 : 10.6 + ((i * 37) % 5 - 2) * .28, fn))
      x.fillStyle = '#0a3b2e'; for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2 + .2; at(a, 8.4, () => { x.beginPath(); x.moveTo(-8, 0); x.quadraticCurveTo(14, -50, -4, -110); x.quadraticCurveTo(22, -55, 8, 0); x.fill() }) }
      return this.free(x3t(c))
    },
    // ------------------------------------------------------------------ build
    build() {
      const T = this.T, sc = this.sc, P = MV_PT, R = this.r
      const [bc] = mkc(4, 4); this.blank = new T.CanvasTexture(bc)
      this.proxM = new T.MeshBasicMaterial({ side: T.DoubleSide }); this.engMats = []; this.cockC = [-12.2, 4.1]; this.baseY = 10
      // studio environment, prefiltered once: warm overhead softbox, side strips, a hot lamp and a green floor bounce
      const es = new T.Scene(); es.add(new T.Mesh(new T.BoxGeometry(20, 20, 20), new T.MeshBasicMaterial({ color: new T.Color(.045, .04, .035), side: T.BackSide })))
      const [gc, gx] = mkc(256, 256); const gg = gx.createRadialGradient(128, 128, 10, 128, 128, 128); gg.addColorStop(0, '#fff'); gg.addColorStop(.6, '#b8b8b8'); gg.addColorStop(1, '#202020'); gx.fillStyle = gg; gx.fillRect(0, 0, 256, 256); const gt = new T.CanvasTexture(gc)
      const sb = (w, h, p, col, k) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: gt, color: new T.Color(col).multiplyScalar(k), side: T.DoubleSide })); m.position.set(...p); m.lookAt(0, 0, 0); es.add(m) }
      sb(20, 1.1, [0, 5.4, -9.6], '#fff2e2', 3.2); sb(20, .9, [0, 8.7, -4.8], '#fff6ec', 1.6); sb(20, .6, [0, 2.6, -9.8], '#ffe6cc', .35); sb(9, 9, [0, 9.6, 1], '#fff3e4', .6)
      sb(1.6, 12, [-9.6, 2, -1], '#ffd9b0', 1.4); sb(1.6, 12, [9.6, 2, 1], '#d8e4ff', 1.1); sb(20, 1.2, [0, .4, 9.7], '#c9dcff', .25)
      const lampS = new T.Mesh(new T.SphereGeometry(1.1, 16, 12), new T.MeshBasicMaterial({ color: new T.Color('#ffd9a8').multiplyScalar(18) })); lampS.position.set(-6, 7.5, -5); es.add(lampS)
      const fl = new T.Mesh(new T.PlaneGeometry(20, 20), new T.MeshBasicMaterial({ color: new T.Color(.12, .15, .13) })); fl.rotation.x = -Math.PI / 2; fl.position.y = -9.8; es.add(fl)
      // r128's PMREMGenerator draws one module-level background box (shared by every renderer) into each cube face before the scene.
      // Rendering it registers this renderer's dispose listeners on that box's geometry and material, and pm.dispose() leaves them,
      // so the renderer, its canvas and the whole detached page would stay reachable after unmount. Catch the box as it renders and
      // dispose it: that fires the renderer's own handlers, which drop the listeners (the box simply re-uploads if it is used again).
      const pm = new T.PMREMGenerator(R), rr = R.render; let bgBox = null
      R.render = function (s, c) { if (!bgBox && s && s.isMesh) bgBox = s; return rr.call(this, s, c) }
      try { this.envRT = pm.fromScene(es, .02) } finally { R.render = rr }
      sc.environment = this.envRT.texture; pm.dispose()
      if (bgBox) { bgBox.geometry.dispose(); bgBox.material.dispose() }
      es.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose() }); gt.dispose()
      // lights: the lamp sits behind and left so its reflection rides the stripes toward the camera
      const spot = this.spot = new T.SpotLight(mv_lc('#ffd9a8'), 2.1, 0, .42, .9, 0); spot.position.set(-170, 240, -120); spot.target.position.set(0, 6, 0); sc.add(spot, spot.target)
      spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024); spot.shadow.camera.near = 150; spot.shadow.camera.far = 650; spot.shadow.bias = -.0002; spot.shadow.normalBias = .04; spot.shadow.radius = 3
      const rim = this.rim = new T.DirectionalLight(mv_lc('#bcd2ff'), .55); rim.position.set(230, 90, 260); sc.add(rim)
      // ---------------- bench, wall, window discs
      const bench = this.mesh(new T.PlaneGeometry(1500, 432), this.S('#ffffff', { map: this.woodTex(), roughness: .55 }), sc); bench.rotation.x = -Math.PI / 2; bench.position.set(0, -2.2, 84)
      const mat = this.mesh(new T.BoxGeometry(400, 2.2, 260), this.S('#c8ccc8', { map: this.benchTex(), roughness: .92 }), sc); mat.position.set(0, -1.1, 0)
      this.addProx(new T.PlaneGeometry(400, 260).rotateX(-Math.PI / 2), 'mat', sc)
      const wall = this.mesh(new T.PlaneGeometry(3600, 1600), this.S('#17130f', { roughness: .95 }), sc, { recv: false }); wall.position.set(0, -100, -905)
      // window discs: soft-edged so the lens turns them into bokeh, never crisp coins
      const [wc, wx] = mkc(128, 128); const wg = wx.createRadialGradient(64, 64, 0, 64, 64, 64); wg.addColorStop(0, '#fff'); wg.addColorStop(.8, '#f2f2f2'); wg.addColorStop(1, '#000'); wx.fillStyle = wg; wx.fillRect(0, 0, 128, 128)
      const disc = new T.CircleGeometry(1, 40), dM = new T.MeshBasicMaterial({ map: new T.CanvasTexture(wc), color: new T.Color('#ffb36b').multiplyScalar(5) }), dI = new T.InstancedMesh(disc, dM, 12), o3 = new T.Object3D()
      const DP = [[-700, -120, 22], [-560, -92, 14], [-470, -140, 18], [-380, -104, 10], [-290, -128, 16], [-200, -90, 12], [-110, -118, 20], [-20, -96, 9], [80, -136, 16], [180, -104, 24], [300, -126, 12], [-820, -100, 15]]
      DP.forEach((d, i) => { o3.position.set(d[0] * 1.4, d[1] * 1.5, -900); o3.scale.setScalar(d[2] * 1.4); o3.updateMatrix(); dI.setMatrixAt(i, o3.matrix); dI.setColorAt(i, new T.Color().setHSL(.07 + .03 * Math.sin(i * 2.1), .9, .55 + .12 * Math.cos(i * 1.3))) })
      dI.instanceMatrix.needsUpdate = true; dI.instanceColor.needsUpdate = true; sc.add(dI)
      // ---------------- props (steel props merged, paper merged)
      const steel = [], add = (g, m, c) => steel.push({ g, m, c })
      // tweezers
      {
        const sh = new T.Shape([new T.Vector2(0, -4), new T.Vector2(100, -.45), new T.Vector2(100, .45), new T.Vector2(0, 4)]); const g = mv_ext(sh, .9, .25, 2)
        const m1 = new T.Matrix4().makeRotationX(-Math.PI / 2); const base = new T.Matrix4().compose(new T.Vector3(120, 1.1, 80), new T.Quaternion().setFromEuler(new T.Euler(0, 2.74, 0)), new T.Vector3(1, 1, 1))
        // their own brushed steel (a rougher, darker finish than the polished props), so the lamp spreads along the blades
        // instead of clipping them white
        const tw = []; for (const s of [-1, 1]) { const mm = base.clone().multiply(new T.Matrix4().makeRotationY(s * .045)).multiply(m1).multiply(new T.Matrix4().makeTranslation(0, s * 1.8, 0)); tw.push({ g, m: mm }) }
        this.mesh(mv_merge(tw), this.S('#6a6d74', { metalness: .8, roughness: .5, envMapIntensity: .45 }), sc, { cast: true })
      }
      // oiler: a lacquered turned handle (its own mesh, below), a steel ferrule and a needle tapering to a point, lying on the
      // mat beside its oil cup (a steel dish with a pool of oil), both well clear of the loupe
      const oilB = this.oilB = new T.Matrix4().compose(new T.Vector3(-58, 2.25, -40), new T.Quaternion().setFromEuler(new T.Euler(0, -Math.PI / 2 - .05, 0)), new T.Vector3(1, 1, 1))
      {
        add(mv_lathe([[0, 45.6], [1.32, 45.6], [1.32, 47], [1.22, 51.5], [.64, 53.6], [0, 53.6]], 32), oilB, [.8, .8, .83])
        add(mv_lathe([[0, 53.4], [.5, 53.4], [.34, 60], [.13, 70], [.035, 76.6], [0, 77]], 24), oilB, [.82, .82, .85])
        add(mv_lathe([[0, 0], [6.1, 0], [6.6, .5], [6.75, 3.4], [6.45, 3.85], [6.05, 3.6], [5.75, 1.3], [0, 1.3]], 48), new T.Matrix4().makeTranslation(-102, 0, -62).multiply(new T.Matrix4().makeRotationX(-Math.PI / 2)), [.74, .75, .78])
      }
      // parts tray
      { const g = mv_lathe([[0, 0], [24, 0], [24, 0], [26, 2], [27, 7], [27, 7], [25.6, 7], [24.8, 2], [0, 2]], 64); add(g, new T.Matrix4().compose(new T.Vector3(84, 0, -58), new T.Quaternion().setFromEuler(new T.Euler(-Math.PI / 2, 0, 0)), new T.Vector3(1, 1, 1)), [.75, .76, .78]) }
      // movement holder: an anodized ring on the mat with three steel jaws gripping the case flank
      {
        const dk = [.06, .065, .08], st = [.78, .79, .82]; add(new T.TorusGeometry(26, 2.1, 16, 120).rotateX(Math.PI / 2), new T.Matrix4().makeTranslation(0, 2.6, 0), dk)
        // low jaws grip the bottom edge of the case flank, placed clear of the crown and the hero camera
        for (const a of [-.26, 1.83, 3.93]) {
          const rot = new T.Matrix4().makeRotationY(-a)
          const post = new T.CylinderGeometry(1.3, 1.5, 6.4, 20); post.translate(23.6, 2 + 3.2, 0); post.applyMatrix4(rot); add(post, null, st)
          // the jaw: a rounded block with a chamfered edge all round (extruded with a bevel, then stood up)
          const jaw = mv_ext(new T.Shape(mv_rrect(0, 0, 3.4, 2.4, .45)), .9, .3, 3); jaw.rotateX(-Math.PI / 2); jaw.translate(22.2, 8.1 - .75, 0); jaw.applyMatrix4(rot); add(jaw, null, st)
          // the knob: straight knurling round its rim
          const knob = new T.CylinderGeometry(1.1, 1.1, 1.6, 96, 1); { const kp = knob.attributes.position; for (let i = 0; i < kp.count; i++) { const x0 = kp.getX(i), z0 = kp.getZ(i), r0 = Math.hypot(x0, z0); if (r0 < .9) continue; const a = Math.atan2(z0, x0), rr = 1.0 + .1 * Math.abs(Math.cos(a * 16)); kp.setX(i, Math.cos(a) * rr); kp.setZ(i, Math.sin(a) * rr) } knob.computeVertexNormals() }
          knob.rotateZ(Math.PI / 2); knob.translate(25.4, 6.2, 0); knob.applyMatrix4(rot); add(knob, null, dk)
        }
      }
      const steelG = mv_merge(steel, true); this.mesh(steelG, this.S('#ffffff', { vertexColors: true, metalness: .9, roughness: .3 }), sc, { cast: true })
      this.addProx(new T.BoxGeometry(100, 6, 14).rotateY(2.74), 'tweezers', sc, new T.Matrix4().makeTranslation(74, 2, 60.5))
      this.addProx(new T.CylinderGeometry(28, 28, 8, 24), 'tray', sc, new T.Matrix4().makeTranslation(84, 4, -58))
      this.addProx(new T.TorusGeometry(26, 3.5, 8, 48).rotateX(Math.PI / 2), 'holder', sc, new T.Matrix4().makeTranslation(0, 2.5, 0))
      this.addProx(mv_cyl(3.2, 78, 12, 0), 'oiler', sc, oilB); this.addProx(new T.CylinderGeometry(7.2, 7.2, 5, 16), 'oiler', sc, new T.Matrix4().makeTranslation(-102, 2.5, -62))
      // the oiler's handle (lacquered wood, not steel) and the oil in the cup
      {
        const hM = new T.MeshPhysicalMaterial({ color: mv_lc('#3a2216'), metalness: 0, roughness: .4, clearcoat: .9, clearcoatRoughness: .18, envMapIntensity: 1 }); this.mats.push(hM); hM.userData.env = 1
        const hd = this.mesh(mv_lathe([[0, 0], [1.2, 0], [1.75, 1.2], [2.05, 6], [2.25, 22], [2.15, 36], [1.7, 44.2], [1.38, 45.8], [0, 45.8]], 40), hM, sc, { cast: true }); hd.applyMatrix4(oilB)
        const oM = new T.MeshPhysicalMaterial({ color: mv_lc('#6b3f0e'), metalness: 0, roughness: .04, clearcoat: 1, clearcoatRoughness: .02, envMapIntensity: 1.8 }); this.mats.push(oM); oM.userData.env = 1.8
        const oil = this.mesh(new T.CircleGeometry(5.7, 40), oM, sc); oil.rotation.x = -Math.PI / 2; oil.position.set(-102, 1.32, -62)
      }
      // loupe
      {
        const lg = mv_lathe([[13, 0], [14.5, 0], [14.5, 0], [14.5, 3], [12.5, 22], [12.5, 22], [10.5, 22], [10.5, 20], [12, 4], [12, 0]], 64); const lp = this.mesh(lg, this.S('#141414', { roughness: .35, metalness: .1 }), sc, { cast: true }); lp.rotation.x = -Math.PI / 2; lp.position.set(-64, 0, -62)
        const lens = this.mesh(new T.CircleGeometry(10.6, 48), new T.MeshPhysicalMaterial({ color: mv_lc('#a9bcc6'), metalness: 0, roughness: .02, clearcoat: 1, clearcoatRoughness: .02, envMapIntensity: 3.2, transparent: true, opacity: .34, depthWrite: false }), sc, { recv: false }); lens.rotation.x = -Math.PI / 2; lens.position.set(-64, 20.4, -62); this.mats.push(lens.material); lens.material.userData.env = 3.2
        const bz = this.mesh(mv_lathe([[10.35, 0], [11.0, 0], [11.15, .35], [10.95, .75], [10.35, .75]], 64), this.M(0, { color: '#d8dade', p: { roughness: .12 }, R: 11 }), sc); bz.rotation.x = -Math.PI / 2; bz.position.set(-64, 20.05, -62)
        this.addProx(new T.CylinderGeometry(15, 15, 22, 20), 'loupe', sc, new T.Matrix4().makeTranslation(-64, 11, -62))
      }
      // paper: service card (slightly arched) + folded certificate, one atlas
      {
        this.paperT = this.paperTex(); const card = new T.PlaneGeometry(72, 36, 20, 6), uv = card.attributes.uv, cp = card.attributes.position; for (let i = 0; i < uv.count; i++) { uv.setY(i, .5 + uv.getY(i) * .5); cp.setZ(i, .6 * Math.sin((cp.getX(i) / 72 + .5) * Math.PI)) } card.computeVertexNormals()
        const ca = new T.PlaneGeometry(78, 78), cb = new T.PlaneGeometry(78, 78); for (let i = 0; i < ca.attributes.uv.count; i++) { ca.attributes.uv.setXY(i, ca.attributes.uv.getX(i) * .5, ca.attributes.uv.getY(i) * .5); cb.attributes.uv.setXY(i, .5 + cb.attributes.uv.getX(i) * .5, cb.attributes.uv.getY(i) * .5) }
        const L = MV_LAYOUT
        const cardM = new T.Matrix4().compose(new T.Vector3(...L.card), new T.Quaternion().setFromEuler(new T.Euler(-Math.PI / 2, 0, L.cardR)), new T.Vector3(1, 1, 1))
        const certBase = new T.Matrix4().compose(new T.Vector3(...L.cert), new T.Quaternion().setFromEuler(new T.Euler(0, L.certR, 0)), new T.Vector3(1, 1, 1))
        const caM = certBase.clone().multiply(new T.Matrix4().makeRotationZ(-.38)).multiply(new T.Matrix4().makeTranslation(-39, 0, 0)).multiply(new T.Matrix4().makeRotationX(-Math.PI / 2))
        const cbM = certBase.clone().multiply(new T.Matrix4().makeTranslation(39, 0, 0)).multiply(new T.Matrix4().makeRotationX(-Math.PI / 2))
        const pg = mv_merge([{ g: card, m: cardM }, { g: ca, m: caM }, { g: cb, m: cbM }])
        this.paperM = this.S('#ffffff', { map: this.paperT, roughness: .85, side: T.DoubleSide, emissive: new T.Color(0, 0, 0) }); this.mesh(pg, this.paperM, sc, { cast: true })
        this.cardP = this.addProx(new T.PlaneGeometry(72, 36), 'card', sc, cardM)
        this.addProx(new T.PlaneGeometry(78, 78), 'cert', sc, caM); this.addProx(new T.PlaneGeometry(78, 78), 'cert', sc, cbM)
        this.cardC = new T.Vector3(...L.card); this.certC = new T.Vector3(39, 0, 0).applyMatrix4(certBase); this.certC.y = 2
      }
      // ---------------- the movement
      const flipG = this.flipG = new T.Group(); flipG.position.set(0, this.baseY, 0); sc.add(flipG)
      const mvG = this.mvG = new T.Group(); mvG.rotation.x = -Math.PI / 2; flipG.add(mvG)
      const dialG = this.dialG = new T.Group(); mvG.add(dialG)
      this.engTex = this.engAtlas()
      // materials
      const plateM = this.M(1, { color: '#c4c5c9', p: { roughness: .3, envMapIntensity: .9 }, f: [1.2, 0, 0, 0], R: 18, part: 'plate' })
      const cdg = (engX, part, ofs) => { const m = this.M(2, { color: '#d4d0c6', p: { roughness: .13, envMapIntensity: 1 }, f: [Math.cos(1.32), Math.sin(1.32), 2.5, ofs || 0], eng: this.engTex, engX, R: 16, part }); this.engMats.push(m); return m }
      const bbM = cdg([P.B[0], P.B[1], 14, 1], 'barrel', 2), tbM = cdg([0, 7, 22, 2], 'train', 8), ckM = cdg([this.cockC[0], this.cockC[1], 11, 3], 'balance', 4)
      const gold = (part, R) => this.M(3, { color: '#d9a74a', p: { roughness: .24 }, f: [2048, 0, 0, 0], R: R || 5, part })
      const steelM = (part, R, f) => this.M(f || 0, { color: '#c9ccd2', p: { roughness: .16 }, f: [256, 0, 0, 0], R: R || 4, part })
      // main plate
      { const s = new T.Shape(mv_ring(180, 17.8)); const g = mv_ext(s, 1.5, .1, 2); g.translate(0, 0, -1.6); this.mesh(g, plateM, mvG, { recv: true }); this.addProx(mv_cyl(17.8, 1.7, 32, -1.6), 'plate') }
      // bridges: tight fillets, polished anglage, windows over the escapement
      const hole = (d, px, py, c, r) => Math.max(d, -(mv_cir(px, py, c) - r))
      const bbF = (x, y) => {
        let d = Math.max(Math.hypot(x, y) - 16.9, Math.hypot(x, y + 31) - 26.8); d = mv_smin(d, mv_cir(x, y, P.B) - 6.0, .4); d = mv_smin(d, mv_cir(x, y, P.W) - 2.5, .4); d = mv_smin(d, mv_cir(x, y, P.C) - 1.7, .4); d = Math.max(d, Math.hypot(x, y) - 16.9)
        return hole(d, x, y, P.C, .55)
      }
      const tbF = (x, y) => {
        const ins = Math.hypot(x, y) - 16.9; let d = mv_smin(mv_cap(x, y, P.T, P.F) - 1.6, mv_cap(x, y, P.F, P.E) - 1.45, .4); d = mv_smin(d, mv_cap(x, y, P.F, [8.2, 11.2]) - 2.0, .4); d = mv_smin(d, mv_cir(x, y, [9.2, 11.2]) - 3.3, .4); d = mv_smin(d, mv_cap(x, y, P.E, P.P) - 1.0, .35); d = Math.max(d, ins)
        d = Math.max(d, -(mv_cir(x, y, P.E) - 2.6)); d = Math.max(d, -(mv_cir(x, y, P.P) - 1.55))
        d = Math.min(d, Math.max(mv_cap(x, y, P.F, P.E) - .4, ins)); d = Math.min(d, mv_cir(x, y, P.E) - .8); d = Math.min(d, mv_cap(x, y, P.E, P.P) - .34); d = Math.min(d, mv_cir(x, y, P.P) - .72)
        for (const c of [P.T, P.F, P.E, P.P]) d = hole(d, x, y, c, .55); return d
      }
      const ckF = (x, y) => { let d = mv_smin(mv_cir(x, y, P.L) - 2.0, mv_cap(x, y, P.L, P.K) - 1.2, .35); d = mv_smin(d, mv_cir(x, y, P.K) - 2.3, .35); d = Math.max(d, Math.hypot(x, y) - 17.0); return hole(d, x, y, P.L, .55) }
      const bridge = (f, box, m, part) => { const s = mv_sdfShape(f, box, .08); const g = mv_ext(s, 1.1, .1, 2); g.translate(0, 0, 2.62); this.mesh(g, m, mvG, { cast: true }); const ps = mv_sdfShape(f, box, .25); const pg = new T.ExtrudeGeometry(ps, { depth: 1.4, bevelEnabled: false, curveSegments: 4 }); pg.translate(0, 0, 2.62); this.addProx(pg, part) }
      bridge(bbF, [-18, -18, 18, 5], bbM, 'barrel'); bridge(tbF, [-10, 1, 15, 17], tbM, 'train'); bridge(ckF, [-19, -3, -6, 11], ckM, 'balance')
      // the escapement shows through its windows: a top-level target so it can be hovered from the full shot
      this.addProx(mv_cyl(2.6, .12, 24, 4.0).translate(P.E[0], P.E[1], 0), 'escapement'); this.addProx(mv_cyl(1.55, .12, 16, 4.0).translate(P.P[0], P.P[1], 0), 'escapement')
      // barrel (toothed drum) under its bridge
      {
        const g1 = mv_ext(mv_gearShape(90, .12, { arbor: .5 }), .32, .02); g1.translate(0, 0, .25); const g2 = mv_cyl(4.95, 1.4, 64, .6)
        const bg = mv_merge([{ g: g1 }, { g: g2 }]); this.barrel = this.mesh(bg, gold('barrel', 6), mvG); this.barrel.position.set(P.B[0], P.B[1], 0)
      }
      // ratchet wheel + click + crown wheel on the barrel bridge
      {
        const rs = mv_ratchetShape(60, 4.55, .32); rs.holes.push(new T.Path(mv_ring(24, .5).reverse())); const rg = mv_ext(rs, .36, .04, 2)
        this.ratchet = this.mesh(rg, this.M(3, { color: '#d4d7dd', p: { roughness: .2 }, f: [2048, 0, 0, 0], R: 5, part: 'barrel' }), mvG); this.ratchet.position.set(P.B[0], P.B[1], 4.03)
        const cw = mv_ext(mv_gearShape(24, .15, { arbor: .3, ad: .9, de: 1.2, tw: .45 }), .3, .03, 2); this.crownW = this.mesh(cw, this.M(3, { color: '#d4d7dd', p: { roughness: .2 }, f: [1024, 0, 0, 0], R: 2, part: 'crown' }), mvG); this.crownW.position.set(P.W[0], P.W[1], 4.03)
        const cp = [5.3 + 5.6 * Math.cos(2.09), -3.06 + 5.6 * Math.sin(2.09)]; this.clickP = cp
        const cf = (x, y) => mv_smin(mv_cap(x, y, [0, 0], [1.6, -1.9]) - .32, mv_cir(x, y, [0, 0]) - .62, .4); const cs = mv_sdfShape(cf, [-1.5, -3, 2.6, 1.4], .05)
        this.click = this.mesh(mv_ext(cs, .3, .04, 2), steelM('barrel', 2), mvG); this.click.position.set(cp[0], cp[1], 4.03); this.click.rotation.z = -.2
        this.addProx(mv_cyl(4.7, .5, 32, 4.0).translate(P.B[0], P.B[1], 0), 'barrel'); this.addProx(mv_cyl(2.0, .5, 16, 4.0).translate(P.W[0], P.W[1], 0), 'crown')
      }
      // train wheels
      const trainM = gold('train', 5)
      const wheel = (N, n, wz, pz, ph, o) => {
        const w = mv_ext(mv_gearShape(N, .12, Object.assign({ arbor: 0 }, o)), .18, .02, 1); w.translate(0, 0, wz); const pn = mv_ext(mv_gearShape(n, .12, { ad: 1.25, de: 1.6, tw: .42, K: 5 }), ph, 0); pn.translate(0, 0, pz); const ar = mv_cyl(.2, 3.1, 12, -.3)
        const g = mv_merge([{ g: w }, { g: pn }, { g: ar }]); return g
      }
      this.wC = this.mesh(wheel(80, 12, 2.05, .2, .5, { spokes: 4, sw: .3, hub: 1.1, rim: .55, rot: .3 }), trainM, mvG); this.wC.position.set(P.C[0], P.C[1], 0)
      this.w3 = this.mesh(wheel(75, 10, 1.0, 1.85, .62, { spokes: 5, sw: .24, hub: .9, rim: .5 }), trainM, mvG); this.w3.position.set(P.T[0], P.T[1], 0)
      this.w4 = this.mesh(wheel(80, 10, 1.55, .85, .5, { spokes: 5, sw: .24, hub: .9, rim: .5, rot: .4 }), trainM, mvG); this.w4.position.set(P.F[0], P.F[1], 0)
      this.addProx(mv_cyl(4.9, .4, 40, 1.95).translate(P.C[0], P.C[1], 0), 'train'); this.addProx(mv_cyl(4.6, .4, 40, .95).translate(P.T[0], P.T[1], 0), 'train'); this.addProx(mv_cyl(4.9, .4, 40, 1.5).translate(P.F[0], P.F[1], 0), 'train')
      // escapement: the pallet stones sit on the escape wheel's tooth-tip circle, 3.5 teeth apart, so a tip always rests on the active stone
      const escM = gold('escapement', 3)
      {
        const psi = Math.atan2(P.P[1] - P.E[1], P.P[0] - P.E[0]), half = Math.PI * 2 / 15 * 1.75, RS = 2.22, Z = .98
        // stone targets on the wheel (angles about E), then expressed in the fork frame for the fork angle that makes each one active
        const tgt = [psi - half, psi + half].map(a => [P.E[0] + Math.cos(a) * RS, P.E[1] + Math.sin(a) * RS, a])
        const rotP = (pt, ang) => { const x = pt[0] - P.P[0], y = pt[1] - P.P[1], c = Math.cos(ang), s = Math.sin(ang); return [x * c - y * s, x * s + y * c] }
        const A = 10 * Math.PI / 180; let st = [rotP(tgt[0], A), rotP(tgt[1], -A)], act = [-A, A]
        // pick the pairing where the idle stone swings clear of the teeth
        const out = (s, ang) => { const c = Math.cos(ang), n = Math.sin(ang), x = P.P[0] + s[0] * c - s[1] * n, y = P.P[1] + s[0] * n + s[1] * c; return Math.hypot(x - P.E[0], y - P.E[1]) }
        if (out(st[0], A) < out(rotP(tgt[0], -A), -A)) { st = [rotP(tgt[0], -A), rotP(tgt[1], A)]; act = [A, -A] }
        this.palStones = st; this.palAct = act; this.escTgt = tgt
        const ew0 = mv_escShape(); const ew = mv_ext(ew0, .16, .015, 1); ew.translate(0, 0, Z); this.escG = ew
        const pn = mv_ext(mv_gearShape(8, .12, { ad: 1.25, de: 1.6, tw: .42, K: 5 }), .42, 0); pn.translate(0, 0, 1.43); const ar = mv_cyl(.17, 3.1, 12, -.3)
        this.escParts = [ew, pn, ar]; this.escZ = Z
        // the fork: body above the wheel at z 1.22, horns down at the roller
        const u = Math.atan2(P.E[1] - P.P[1], P.E[0] - P.P[0]), w = Math.atan2(P.L[1] - P.P[1], P.L[0] - P.P[0]); this.palU = u
        const sh = (v, k) => { const l = Math.hypot(v[0], v[1]); return [v[0] * (1 - k / l), v[1] * (1 - k / l)] }, a1 = sh(st[0], .34), a2 = sh(st[1], .34), tl = [Math.cos(w) * (Math.hypot(P.L[0] - P.P[0], P.L[1] - P.P[1]) - 1.02), Math.sin(w) * (Math.hypot(P.L[0] - P.P[0], P.L[1] - P.P[1]) - 1.02)]
        const pf = (x, y) => {
          let dd = mv_smin(mv_cap(x, y, [0, 0], a1) - .22, mv_cap(x, y, [0, 0], a2) - .22, .25); dd = mv_smin(dd, mv_cap(x, y, [0, 0], tl) - .17, .3); dd = mv_smin(dd, mv_cir(x, y, [0, 0]) - .45, .3); dd = mv_smin(dd, mv_cir(x, y, tl) - .34, .25)
          return Math.max(dd, -(mv_cir(x, y, [tl[0] + Math.cos(w) * .18, tl[1] + Math.sin(w) * .18]) - .15))
        }
        const fs = mv_sdfShape(pf, [-4.5, -4.5, 4.5, 4.5], .04); this.pal = this.mesh(mv_ext(fs, .1, .01, 1), steelM('escapement', 3), mvG); this.pal.position.set(P.P[0], P.P[1], 1.22)
        this.addProx(mv_cyl(2.6, .4, 16, 1.0).translate(P.P[0], P.P[1], 0), 'escapement')
      }
      // balance: rim, arms, timing screws, hub, roller
      const balM = this.M(3, { color: '#d8b46c', p: { roughness: .22 }, f: [1024, 0, 0, 0], R: 5.4, part: 'balance' })
      {
        const rimP = [[4.5, 0], [5.0, 0], [5.0, 0], [5.06, .05], [5.06, .5], [5.0, .55], [5.0, .55], [4.5, .55], [4.5, .55], [4.45, .5], [4.45, .05], [4.5, 0]]; const parts = [{ g: mv_lathe(rimP, 96) }]
        for (let k = 0; k < 3; k++) { const a = k * Math.PI * 2 / 3 + .5, b = new T.BoxGeometry(4.0, .34, .24); parts.push({ g: b, m: mv_m4(Math.cos(a) * 2.55, Math.sin(a) * 2.55, .25, a) }) }
        parts.push({ g: mv_cyl(.62, .4, 24, .05) })
        for (let k = 0; k < 18; k++) { const a = k * Math.PI * 2 / 18 + .17, g = new T.CylinderGeometry(.17, .17, .4, 10); g.rotateZ(Math.PI / 2); parts.push({ g, m: mv_m4(Math.cos(a) * 5.22, Math.sin(a) * 5.22, .27, a) }); const hd = new T.CylinderGeometry(.24, .24, .12, 12); hd.rotateZ(Math.PI / 2); parts.push({ g: hd, m: mv_m4(Math.cos(a) * 5.42, Math.sin(a) * 5.42, .27, a) }) }
        parts.push({ g: mv_cyl(.13, 3.0, 10, -1.75) }); parts.push({ g: mv_cyl(.95, .22, 24, -.6) })
        const bg = this.balG = mv_merge(parts); this.bal = this.mesh(bg, balM, mvG, { cast: true }); this.bal.position.set(P.L[0], P.L[1], 1.78)
        // motion ghosts: lit copies of the balance, spread over 1/120 s
        this.ghostM = this.M(3, { color: '#d8b46c', p: { roughness: .22, transparent: true, opacity: 0, depthWrite: false }, f: [1024, 0, 0, 0], R: 5.4 }); this.ghost = new T.InstancedMesh(bg, this.ghostM, 4); this.ghost.frustumCulled = false; this.ghost.receiveShadow = false; mvG.add(this.ghost)
        this.addProx(mv_cyl(5.5, .7, 40, 1.75).translate(P.L[0], P.L[1], 0), 'balance')
      }
      // hairspring: a live ribbon, rewritten every frame
      {
        const N = this.hsN = 840, pos = new Float32Array(N * 4 * 3), idx = []; for (let i = 0; i < N - 1; i++) { const a = i * 4, b = a + 4; for (let q = 0; q < 4; q++) { const q1 = (q + 1) % 4; idx.push(a + q, b + q, b + q1, a + q, b + q1, a + q1) } }
        const g = this.hsG = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setIndex(idx); g.attributes.position.setUsage(T.DynamicDrawUsage); g.boundingSphere = new T.Sphere(new T.Vector3(0, 0, 0), 6)
        this.hs = this.mesh(g, new T.MeshPhysicalMaterial({ color: mv_lc('#c6cad6'), metalness: 1, roughness: .18, flatShading: true, side: T.DoubleSide }), mvG); this.mats.push(this.hs.material); this.hs.material.userData.env = 1; this.hs.position.set(P.L[0], P.L[1], 2.34); this.hs.frustumCulled = false
      }
      // regulator index with its stud carrier (one mesh), and the hack brake lever
      {
        const ra = Math.atan2(P.K[1] - P.L[1], P.K[0] - P.L[0]); const tip = [Math.cos(ra) * 4.95, Math.sin(ra) * 4.95]
        const rf = (x, y) => { let d = mv_smin(mv_cir(x, y, [0, 0]) - 1.05, mv_cap(x, y, [0, 0], tip) - .18 - .14 * (1 - Math.min(1, Math.hypot(x, y) / 5)), .6); d = mv_smin(d, mv_cap(x, y, [0, 0], [Math.cos(ra + Math.PI) * 1.9, Math.sin(ra + Math.PI) * 1.9]) - .3, .5); return Math.max(d, -(mv_cir(x, y, [0, 0]) - .6)) }
        const rs = mv_sdfShape(rf, [-4.4, -4.7, 2.4, 2.4], .04)
        const sa = ra + .42, sp = [Math.cos(sa) * 3.4, Math.sin(sa) * 3.4]; this.studA = sa
        const regG = mv_merge([{ g: mv_ext(rs, .1, .025, 2) }, { g: new T.BoxGeometry(.9, .55, .42), m: mv_m4(sp[0], sp[1], .21, sa) }, { g: mv_cyl(.14, 1.7, 10, -1.69), m: mv_m4(sp[0], sp[1], 0) }])
        this.reg = this.mesh(regG, steelM('regulator', 3.5), mvG); this.reg.position.set(P.L[0], P.L[1], 3.99)
        const pm = new T.Matrix4().makeRotationZ(ra); const rp = new T.BoxGeometry(5.1, .7, .4); rp.translate(2.4, 0, .05); rp.applyMatrix4(pm); rp.translate(P.L[0], P.L[1], 4.0); this.addProx(rp, 'regulator')
        // brake lever: pivots 7.6 mm from the balance axis, its tip reaches the timing-screw circle only when the crown is pulled
        const lpA = -1.1, lp = this.levP = [P.L[0] + Math.cos(lpA) * 7.6, P.L[1] + Math.sin(lpA) * 7.6]; const la = Math.atan2(P.L[1] - lp[1], P.L[0] - lp[0])
        const lf = (x, y) => mv_smin(mv_cir(x, y, [0, 0]) - .45, mv_cap(x, y, [0, 0], [1.94, 0]) - .16, .3); const ls = mv_sdfShape(lf, [-1, -1, 2.6, 1], .04)
        this.lev = this.mesh(mv_ext(ls, .1, .01, 1), steelM('crown', 2), mvG); this.lev.position.set(lp[0], lp[1], 2.0); this.levA = la; this.lev.rotation.z = la + .55
      }
      // jewels (own layer, refracting the opaque pass): flat rubies set flush in polished gold chatons
      this.jewM = new T.ShaderMaterial({
        uniforms: { uBg: { value: null }, uRes: { value: new T.Vector2(1, 1) }, uLamp: { value: 1 }, uLP: { value: new T.Vector3() }, uHov: { value: 0 } },
        vertexShader: `varying vec3 vWN; varying vec3 vWP; void main(){ mat4 m=modelMatrix;
#ifdef USE_INSTANCING
 m=m*instanceMatrix;
#endif
 vec4 wp=m*vec4(position,1.); vWP=wp.xyz; vWN=normalize(mat3(m)*normal); gl_Position=projectionMatrix*viewMatrix*wp; }`,
        fragmentShader: `uniform sampler2D uBg; uniform vec2 uRes; uniform float uLamp; uniform vec3 uLP; uniform float uHov; varying vec3 vWN; varying vec3 vWP;
void main(){ vec3 n=normalize(vWN), v=normalize(cameraPosition-vWP); if(dot(n,v)<0.) n=-n; float nv=clamp(dot(n,v),0.,1.);
 vec3 vn=(viewMatrix*vec4(n,0.)).xyz; vec3 bg=texture2D(uBg,gl_FragCoord.xy/uRes+vn.xy*.06).rgb;
 float t=1.+(1.-nv)*1.7; vec3 col=bg*exp(-vec3(.2,2.2,2.)*t)*1.9+vec3(.5,.012,.03)*.22*(.2+.8*uLamp);
 vec3 R=reflect(-v,n); float env=smoothstep(.5,.9,R.y)*1.5+smoothstep(.82,.97,dot(R,normalize(vec3(-.5,.45,.7))))*1.3+.03;
 float F=.05+.95*pow(1.-nv,5.); col+=vec3(1.,.93,.88)*env*F*(.12+.88*uLamp);
 vec3 L=normalize(uLP-vWP); col+=vec3(1.,.9,.82)*pow(max(dot(R,L),0.),260.)*22.*uLamp; col+=vec3(.9,.1,.2)*uHov*.35;
 gl_FragColor=vec4(col,1.); }`
      })
      {
        const jg = mv_lathe([[0, -.14], [.5, -.14], [.5, .005], [.45, .028], [.3, .045], [0, .05]], 28); const J = this.jew = new T.InstancedMesh(jg, this.jewM, 14); J.layers.set(1); J.layers.enable(2); J.userData.part = 'jewels'; mvG.add(J); this.prox.push(J)
        const top = [[...P.C, 3.88], [...P.T, 3.88], [...P.F, 3.88], [...P.E, 3.88], [...P.P, 3.88], [...P.L, 3.88]], bot = [[...P.T, -1.5], [...P.F, -1.5], [...P.E, -1.5], [...P.P, -1.5], [...P.L, -1.5], [...P.C, -1.5], [...P.L, -1.62], [...P.B, -1.5]]
        top.concat(bot).forEach((p, i) => { J.setMatrixAt(i, mv_m4(p[0], p[1], p[2])) }); J.frustumCulled = false
        // pallet stones and the impulse jewel move every beat
        const pj = this.jewP = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), this.jewM, 3); pj.layers.set(1); pj.layers.enable(2); pj.userData.part = 'jewels'; pj.instanceMatrix.setUsage(T.DynamicDrawUsage); pj.frustumCulled = false; mvG.add(pj); this.prox.push(pj)
        const ch = new T.InstancedMesh(mv_lathe([[.8, -.02], [.8, .03], [.74, .065], [.56, .065], [.5, .03], [.5, -.02]], 40), this.M(0, { color: '#d8a548', p: { roughness: .14 }, R: 1, part: 'jewels', polish: 0 }), top.length)
        top.forEach((p, i) => ch.setMatrixAt(i, mv_m4(p[0], p[1], 3.88))); mvG.add(ch)
      }
      // lathe profiles run bottom-up so LatheGeometry faces point outward
      // blued screws: the slot is cut in the shader, the heads are proper steel
      {
        const head = mv_lathe([[0, 0], [.55, 0], [.55, .08], [.53, .13], [.46, .19], [.36, .215], [0, .22]], 32); const sm = this.M(4, { color: '#ffffff', p: { roughness: .24, metalness: .55 }, R: 1, part: 'screws' })
        const sp = [[P.B[0] + 5.45 * Math.cos(3.054), P.B[1] + 5.45 * Math.sin(3.054), 3.92], [P.B[0] + 5.45 * Math.cos(1.047), P.B[1] + 5.45 * Math.sin(1.047), 3.92], [3.2, -14.6, 3.92], [P.W[0], P.W[1], 4.36], [P.B[0], P.B[1], 4.42, 1.6], [10.6, 12.6, 3.92], [-1.64, 6.25, 3.92], [P.K[0], P.K[1], 3.92], [-12.6, -9.8, 3.92], [11.6, -9.6, 3.92], [-5.78, 15.9, 0], [this.clickP[0], this.clickP[1], 4.36]]
        const I = this.scr = new T.InstancedMesh(head, sm, sp.length); sp.forEach((p, i) => I.setMatrixAt(i, mv_m4(p[0], p[1], p[2], i * 1.7, 0, p[3] || 1))); I.layers.enable(2); I.userData.part = 'screws'; mvG.add(I); this.prox.push(I)
        const I2 = new T.InstancedMesh(head, sm, 14); for (let i = 0; i < 14; i++) { const a = i * 2.4, r = Math.sqrt(i / 14) * 19; I2.setMatrixAt(i, new T.Matrix4().compose(new T.Vector3(84 + Math.cos(a) * r, 2.4, -58 + Math.sin(a) * r), new T.Quaternion().setFromEuler(new T.Euler(-Math.PI / 2 + rnd(-.5, .5), 0, rnd(0, 6))), new T.Vector3(2.2, 2.2, 2.2))) }
        I2.layers.enable(2); I2.userData.part = 'screws'; sc.add(I2); this.prox.push(I2)
      }
      // stem and crown: 24 deep flutes
      {
        const kn = new T.CylinderGeometry(2.55, 2.55, 2.9, 144, 1); const pa = kn.attributes.position; for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), z = pa.getZ(i), a = Math.atan2(z, x), r = 2.33 + .22 * Math.abs(Math.cos(a * 12)); pa.setX(i, Math.cos(a) * r); pa.setZ(i, Math.sin(a) * r) } kn.computeVertexNormals(); kn.rotateZ(-Math.PI / 2); kn.translate(23.25, 0, 0)
        const cap = new T.CylinderGeometry(2.2, 2.35, .3, 48); cap.rotateZ(-Math.PI / 2); cap.translate(24.82, 0, 0); const stem = new T.CylinderGeometry(.48, .48, 10, 16); stem.rotateZ(Math.PI / 2); stem.translate(16.8, 0, 0); const tube = new T.CylinderGeometry(1.3, 1.3, 1.4, 32); tube.rotateZ(Math.PI / 2); tube.translate(21.4, 0, 0)
        const cg = mv_merge([{ g: kn }, { g: cap }, { g: stem }, { g: tube }]); const crM = this.M(0, { color: '#dfe1e6', p: { roughness: .2, envMapIntensity: 1.7 }, R: 3, part: 'crown' }); this.crown = this.mesh(cg, crM, mvG, { cast: true }); this.crown.position.set(0, 0, 1.0)
        this.crownP = this.addProx(mv_cyl(2.8, 4.2, 16, -2.1).rotateY(Math.PI / 2).translate(23.3, 0, 1.0), 'crown')
      }
      // case ring: polished bezel flats, brushed flank, the engraved rim, and the sapphire back
      {
        const cp = [[18.05, -2.6], [19.8, -2.6], [19.8, -2.6], [20.35, -2.1], [20.6, -1.2], [20.75, .4], [20.75, 1.8], [20.6, 3.4], [20.4, 4.3], [19.9, 4.9], [19.9, 4.9], [18.35, 4.9], [18.35, 4.9], [18.05, 4.6], [18.05, 4.6], [18.05, -2.6]]
        const g = mv_lathe(cp, 160); const cm = this.M(5, { color: '#e2e4e9', p: { roughness: .17, envMapIntensity: 1.9 }, eng: this.engTex, engX: [0, 0, 44, 4], R: 21, part: 'case' }); this.engMats.push(cm); this.caseR = this.mesh(g, cm, mvG, { cast: true })
        this.addProx(mv_lathe([[18.2, 4.95], [20.4, 4.95]], 48), 'case'); this.addProx(mv_cyl(20.7, 7.2, 48, -2.6, true), 'case')
        const sap = new T.Mesh(new T.CircleGeometry(18.4, 96), new T.MeshPhysicalMaterial({ color: mv_lc('#ffffff'), metalness: 0, roughness: .03, transparent: true, opacity: .07, depthWrite: false, envMapIntensity: 1.6, clearcoat: 1 })); sap.position.z = 4.7; mvG.add(sap); this.mats.push(sap.material); sap.material.userData.env = 1.6
      }
      // ---------------- dial side
      {
        const R = 17.5; const n = 40; const ag = [], a0 = -Math.PI / 2
        for (let i = 0; i <= n; i++) { const a = a0 - .44 + .88 * i / n; ag.push(new T.Vector2(Math.cos(a) * 12.7, Math.sin(a) * 12.7)) }
        for (let i = 0; i <= n; i++) { const a = a0 + .4 - .8 * i / n; ag.push(new T.Vector2(Math.cos(a) * 8.7, Math.sin(a) * 8.7)) }
        const s = new T.Shape(mv_ring(160, R)); s.holes.push(new T.Path(ag.reverse()))
        // the day-date window at 3 o'clock, clear of the 3 o'clock index (which starts at x 14.15)
        s.holes.push(new T.Path(mv_rrect(10.6, 0, 3.0, 1.32, .16).reverse()))
        const g = new T.ShapeGeometry(s, 24), pa = g.attributes.position, uv = g.attributes.uv, nr = g.attributes.normal
        for (let i = 0; i < pa.count; i++) { uv.setXY(i, .5 + pa.getX(i) / 36.4, .5 - pa.getY(i) / 36.4); nr.setXYZ(i, 0, 0, -1) }
        const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t }
        this.dialT = this.dialTex(); const dm = this.dialM = this.M(3, { color: '#ffffff', p: { map: this.dialT, metalness: .35, roughness: .36, clearcoat: .6, clearcoatRoughness: .12 }, f: [2048, 0, 0, 0], R: 18, part: 'dial' }); dm.userData.u.uSw.value.w = 0
        const dial = this.mesh(g, dm, dialG); dial.position.z = -2.2
        const sg = new T.CircleGeometry(13.5, 96), sp = sg.attributes.position, su = sg.attributes.uv, sn = sg.attributes.normal; for (let i = 0; i < sp.count; i++) { su.setXY(i, .5 + sp.getX(i) / 27, .5 - sp.getY(i) / 27); sn.setXYZ(i, 0, 0, -1) }
        const si = sg.index.array; for (let i = 0; i < si.length; i += 3) { const t = si[i + 1]; si[i + 1] = si[i + 2]; si[i + 2] = t }
        this.sea = this.mesh(sg, this.S('#ffffff', { map: this.seaTex(), roughness: .5, emissive: mv_lc('#0a2a33'), emissiveIntensity: .25 }), dialG); this.sea.position.z = -1.85
        this.addProx(mv_cyl(17.5, .2, 48, -2.35), 'dial', dialG); this.addProx(mv_cyl(4.3, .25, 32, -2.5).translate(0, 8.2, 0), 'seconds', dialG)
        const apG = new T.BoxGeometry(9, 4.2, .3); apG.translate(0, -10.7, -2.45); this.addProx(apG, 'sea', dialG)
        // applied indices with lume inserts
        const ixM = this.M(0, { color: '#e8eaee', p: { roughness: .12 }, R: 2, part: 'dial' })
        this.lumeM = new T.MeshStandardMaterial({ color: mv_lc('#cfe3c6'), roughness: .55, emissive: mv_lc('#46ff9a'), emissiveIntensity: 0 }); this.mats.push(this.lumeM); this.lumeM.userData.env = 1
        const bi = new T.InstancedMesh(new T.BoxGeometry(.72, 2.4, .36), ixM, 13), li = new T.InstancedMesh(new T.BoxGeometry(.32, 1.9, .1), this.lumeM, 13)
        let q = 0; for (let h = 0; h < 12; h++) {
          const a = h / 12 * Math.PI * 2, d = [Math.sin(a), -Math.cos(a)], rot = Math.atan2(d[1], d[0]) - Math.PI / 2; const ofs = h === 0 ? [-.55, .55] : [0]
          for (const o of ofs) { const px = d[0] * 15.35 + Math.cos(a) * o, py = d[1] * 15.35 + Math.sin(a) * o; bi.setMatrixAt(q, mv_m4(px, py, -2.38, rot)); li.setMatrixAt(q, mv_m4(px, py, -2.59, rot)); q++ }
        }
        bi.count = q; li.count = q; dialG.add(bi, li)
        // hands
        const handS = (len, w, tail) => { const s = new T.Shape([new T.Vector2(0, tail), new T.Vector2(-w * .5, 0), new T.Vector2(0, -len), new T.Vector2(w * .5, 0)]); s.holes.push(new T.Path(mv_ring(16, .32))); return s }
        const hm = this.M(0, { color: '#eef0f4', p: { roughness: .1 }, R: 9, part: 'dial' })
        const mk = (len, w, tail, z, lumeL) => {
          const g = mv_merge([{ g: mv_ext(handS(len, w, tail), .08, .03, 2) }, { g: mv_cyl(.7, .12, 24, 0) }]); const h = this.mesh(g, hm, dialG, { cast: false }); h.position.z = z
          const ls = new T.Shape([new T.Vector2(0, -1.6), new T.Vector2(-w * .2, -2.6), new T.Vector2(0, -lumeL), new T.Vector2(w * .2, -2.6)]); const lm = new T.Mesh(new T.ShapeGeometry(ls), this.lumeM); lm.position.z = -.025; lm.rotation.x = Math.PI; lm.scale.y = -1; h.add(lm); return h
        }
        this.hH = mk(9.2, 1.25, 1.6, -2.55, 8); this.hM = mk(14.2, 1.0, 2.0, -2.78, 12.9)
        const sh = mv_merge([{ g: mv_ext(new T.Shape([new T.Vector2(-.07, 1.1), new T.Vector2(-.05, -3.7), new T.Vector2(.05, -3.7), new T.Vector2(.07, 1.1)]), .05, .01, 1) }, { g: mv_cyl(.32, .1, 20, 0) }])
        this.hS = this.mesh(sh, hm, dialG); this.hS.position.set(0, 8.2, -2.4)
        const [fc, fx] = mkc(256, 128); fx.fillStyle = '#fff'; fx.font = '700 64px "IBM Plex Mono", monospace'; fx.textAlign = 'center'; fx.textBaseline = 'middle'; fx.fillText('60 s', 128, 66)
        this.flashM = new T.MeshBasicMaterial({ map: x3t(fc), color: new T.Color(.4, 4, 1.6), transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending })
        const fp = this.flashP = new T.Mesh(new T.PlaneGeometry(4, 2), this.flashM); fp.position.set(0, 9.75, -2.42); fp.rotation.x = Math.PI; fp.visible = false; dialG.add(fp)
        // day-date at 3: the printed disc sits under the window (between the dial at -2.2 and the sea at -1.85), an applied frame rings it
        this.dateT = this.dateTex()
        const dd = this.mesh(new T.PlaneGeometry(3.3, 1.6), this.S('#ffffff', { map: this.dateT, roughness: .6 }), dialG); dd.position.set(10.6, 0, -2.05); dd.rotation.x = Math.PI
        const fr = new T.Shape(mv_rrect(10.6, 0, 3.3, 1.62, .3)); fr.holes.push(new T.Path(mv_rrect(10.6, 0, 3.0, 1.32, .16).reverse()))
        const frm = this.mesh(mv_ext(fr, .04, .025, 3), this.M(0, { color: '#e8eaee', p: { roughness: .1 }, R: 2, part: 'date' }), dialG); frm.position.z = -2.31
        this.addProx(new T.BoxGeometry(3.7, 2.0, .3).translate(10.6, 0, -2.45), 'date', dialG)
        // power reserve at 9: a blued hand on its own pivot, driven by the real wind (simulate), resting a sixth up the scale at the floor
        const hf = (px, py) => { const t = clamp((py + 3.9) / 4.2, 0, 1); let d = mv_cap(px, py, [0, .3], [0, -3.9]) - (.035 + .12 * t); d = mv_smin(d, mv_cir(px, py, [0, .8]) - .22, .12); return mv_smin(d, mv_cir(px, py, [0, 0]) - .3, .1) }
        const rs = mv_sdfShape(hf, [-.7, -4.2, .7, 1.3], .02)
        // (the blued finish is the screws': heat-blue shifting to violet at grazing angles; no slot, since the hand is thinner than the head)
        this.resH = this.mesh(mv_ext(rs, .045, .012, 2), this.M(4, { color: '#ffffff', p: { roughness: .2, metalness: .6 }, R: 1, part: 'reserve' }), dialG, { cast: false }); this.resH.position.set(-11.2, 0, -2.40)
        const cap = new T.SphereGeometry(.33, 28, 8, 0, Math.PI * 2, 0, Math.PI / 2); cap.rotateX(-Math.PI / 2); cap.scale(1, 1, .5)
        this.mesh(cap, hm, this.resH, { cast: false })
        this.resH.rotation.z = RES_BASE - lerp(-RES_A, RES_A, clamp((this.wind - .3) / .7, 0, 1))
        this.addProx(mv_cyl(3.9, .25, 32, -2.5).translate(-9.6, 0, 0), 'reserve', dialG)
      }
      // everything rendered on the bridge side is skipped once the dial faces up
      this.bridgeSide = mvG.children.filter(o => o !== dialG && o !== this.caseR && o !== this.crown && (o.isMesh || o.isInstancedMesh) && o.material !== this.proxM); this.bsVis = true
      // the escape wheel is phased so a tooth tip rests on the active stone's locking face at every beat
      {
        const P2 = MV_PT, tw = Math.PI * 2 / 15, tc = 1 * .2 / 3600 * Math.PI * 2, mesh = (t1, N1, N2, c1, c2) => { const al = Math.atan2(c2[1] - c1[1], c2[0] - c1[0]); return al + Math.PI - Math.PI / N2 - (N1 / N2) * (t1 - al) }
        const te = mesh(mesh(mesh(tc, 80, 10, P2.C, P2.T), 75, 10, P2.T, P2.F), 80, 8, P2.F, P2.E)
        // at rest after beat 0 the fork sits at palAct for side -1; that stone is active
        const ai = this.palAct[0] < 0 ? 0 : 1, target = this.escTgt[ai][2] + .065, tip = -.51 * tw
        let dl = target - (te + tip); dl = dl - Math.floor(dl / tw) * tw; this.escDel = dl
        this.escParts[0].rotateZ(dl)
        this.wE = this.mesh(mv_merge(this.escParts.map(g => ({ g }))), escM, mvG); this.wE.position.set(P2.E[0], P2.E[1], 0); this.bridgeSide.push(this.wE)
        this.addProx(mv_cyl(2.35, .4, 24, .9).translate(P2.E[0], P2.E[1], 0), 'escapement')
      }
      // camera poses
      this.home = { yaw: .3, pitch: .46, dist: 82, t: new T.Vector3(0, this.baseY + 2, 0) }
      // composer: scene to a HalfFloat target with depth, jewels on top, half-res DOF gather and fill, full-res composite, bloom, grade, FXAA
      const half = R.capabilities.isWebGL2 ? T.HalfFloatType : T.UnsignedByteType, rto = { type: half, minFilter: T.LinearFilter, magFilter: T.LinearFilter, format: T.RGBAFormat, depthBuffer: false }
      this.rt = new T.WebGLRenderTarget(4, 4, { type: half, minFilter: T.LinearFilter, magFilter: T.LinearFilter, format: T.RGBAFormat })
      this.rt.depthTexture = new T.DepthTexture(4, 4); this.rt.depthTexture.type = R.capabilities.isWebGL2 ? T.UnsignedIntType : T.UnsignedShortType
      this.rtH = new T.WebGLRenderTarget(2, 2, rto); this.rtD1 = new T.WebGLRenderTarget(2, 2, Object.assign({}, rto, { minFilter: T.NearestFilter, magFilter: T.NearestFilter })); this.rtD2 = new T.WebGLRenderTarget(2, 2, Object.assign({}, rto, { minFilter: T.NearestFilter, magFilter: T.NearestFilter }))
      this.cpQ = new T.FullScreenQuad(new T.ShaderMaterial({ uniforms: { t: { value: null } }, vertexShader: MV_VS, fragmentShader: 'uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor=texture2D(t,vUv); }', depthTest: false, depthWrite: false }))
      this.gq = new T.FullScreenQuad(new T.ShaderMaterial(Object.assign({}, MV_DOFG, { uniforms: T.UniformsUtils.clone(MV_DOFG.uniforms), defines: { TAPS: this.small ? 24 : 48 }, depthTest: false, depthWrite: false })))
      this.fq = new T.FullScreenQuad(new T.ShaderMaterial(Object.assign({}, MV_FILL, { uniforms: T.UniformsUtils.clone(MV_FILL.uniforms), depthTest: false, depthWrite: false })))
      const gu = this.gq.material.uniforms; gu.uScene.value = this.rt.texture; gu.uDepth.value = this.rt.depthTexture; gu.uRes.value = new T.Vector2(1, 1)
      this.fq.material.uniforms.t.value = this.rtD1.texture; this.fq.material.uniforms.uH.value = new T.Vector2(1, 1)
      const crt = new T.WebGLRenderTarget(4, 4, rto)
      this.comp = new T.EffectComposer(R, crt)
      this.dof = new T.ShaderPass(MV_DOF); const du = this.dof.uniforms; du.uScene.value = this.rt.texture; du.uDepth.value = this.rt.depthTexture; du.uDof.value = this.rtD2.texture; du.uRes.value = new T.Vector2(1, 1); du.uH.value = new T.Vector2(1, 1)
      this.bloom = new T.UnrealBloomPass(new T.Vector2(256, 256), .28, .5, 2.2)
      this.grade = new T.ShaderPass(MV_GRADE); this.fxaa = new T.ShaderPass(T.FXAAShader)
      this.comp.addPass(this.dof); this.comp.addPass(this.bloom); this.comp.addPass(this.grade); this.comp.addPass(this.fxaa)
      this.envMats = this.mats.slice()
      // scratch objects reused every frame
      this.tmp = { o: new T.Object3D(), m: new T.Matrix4(), q: new T.Quaternion(), v: new T.Vector3(), s: new T.Vector3(), e: new T.Euler(), f: new T.Vector3(), z: new T.Vector3(0, 0, 1) }
      // pose scratch for the tour evaluator: travel ends (A, B), detail and brake keys, the evaluated pose (E) and the blended one (O)
      const pz = () => ({ yaw: 0, pitch: 0, dist: 1, ap: 1, side: 0, t: new T.Vector3(), f: new T.Vector3() })
      this.pz = { A: pz(), B: pz(), D: pz(), K: pz(), E: pz(), O: pz(), C: pz() }; this.fpW = new T.Vector3(); this.spotDef = { p: new T.Vector3(-170, 240, -120), t: new T.Vector3(0, 6, 0) }
      // refs like 'shot:balance' and 'bench:cert', parsed once
      this.refs = {}; for (const id in MV_CAM) for (const k of ['cam', 'detail', 'brake']) { const r = MV_CAM[id][k]; if (r && !this.refs[r]) { const [kind, name] = r.split(':'); const S = kind === 'shot' ? MV_SHOT[name] : MV_BENCH[name]; if (S) this.refs[r] = { kind, S, tv: S.t && !S.home ? (Array.isArray(S.t) ? new T.Vector3(...S.t) : this[S.t]) : null } } }
      // intro: low and raking on a timing screw while the balance swings through focus, then an arcing pull back. It plays only when the
      // page opens on the arrival (no hash, motion allowed, not a plate capture) and the reader hasn't already scrolled past it.
      const ia = MV_INTRO.screw, rimL = this.toW(P.L[0] + 5.42 * Math.cos(ia), P.L[1] + 5.42 * Math.sin(ia), 2.05, 0)
      if (!RM && !this.noIntro && !PLATES && START === 0 && this.Pt <= 1.001) { this.intro = { t: 0, a: { yaw: MV_INTRO.yaw, pitch: MV_INTRO.pitch, dist: MV_INTRO.dist, t: rimL.clone() } }; this.setPose(this.cur, this.intro.a); this.setPose(this.goal, this.intro.a); this.fz = MV_INTRO.dist; this.fzSnap = false }
      else { this.intro = null; this.setPose(this.cur, this.home); this.setPose(this.goal, this.home) }
      if (RM) E.run.hidden = false
      this.labels(); this.hint()
      this.updHack(0); this.simulate(0, performance.now() / 1000)
    },
    toW(x, y, z, f) { const T = this.T, v = new T.Vector3(x, y, z); v.applyAxisAngle(new T.Vector3(1, 0, 0), -Math.PI / 2); v.applyAxisAngle(new T.Vector3(1, 0, 0), f * Math.PI); return v.add(new T.Vector3(0, this.baseY, 0)) },
    setPose(d, s) { d.yaw = s.yaw; d.pitch = s.pitch; d.dist = s.dist; d.t.copy(s.t) },
    // ------------------------------------------------------------------ input (every listener carries the AbortController signal, so dispose() removes them all)
    bind() {
      const cv = this.cv; let drag = null; const pts = new Map(); let pinch = null
      const hitAt = ev => { x3ndc(cv, ev, this.ndc); return this.raycast() }
      const setPart = k => k === 'dial' || k === 'seconds' || k === 'sea' || k === 'date' || k === 'reserve'
      on(cv, 'pointerdown', ev => {
        if (!this.built || this.dead) return; pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY })
        // two fingers pinch-zoom only while exploring; in the tour a pinch does nothing
        if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = this.explore ? { d: Math.hypot(a.x - b.x, a.y - b.y) } : null; drag = null; this.dragging = false; return }
        const h = hitAt(ev); let mode = 'orbit'
        if (h && h.part === 'crown' && this.flip < .5 && !this.hack) mode = 'crown'
        else if (h && this.hack && setPart(h.part) && this.flip > .5) { mode = 'set'; if (this.explore) this.lock = { p: h.p.clone(), until: Infinity } }
        drag = { x: ev.clientX, y: ev.clientY, lx: ev.clientX, ly: ev.clientY, m: 0, mode, type: ev.pointerType, h, ang: mode === 'set' ? this.dialAng(ev) : 0 }
        this.dragging = true
        if (ev.pointerType === 'mouse') { try { cv.setPointerCapture(ev.pointerId) } catch (_) { } }
        this.endIntro(true)
      })
      on(cv, 'pointermove', ev => {
        if (this.dead) return
        if (pts.has(ev.pointerId)) pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY })
        this.m = x3ndc(cv, ev, this.ndc); this.pType = ev.pointerType; this.over = true
        if (pinch && pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (d > 0 && pinch.d > 0) { const f = pinch.d / d; this.zoomBy(f) } pinch.d = d; this.kick(); return }
        if (drag) {
          const dx = ev.clientX - drag.lx, dy = ev.clientY - drag.ly; drag.lx = ev.clientX; drag.ly = ev.clientY; drag.m = Math.max(drag.m, Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y))
          if (drag.m > 4) {
            cv.classList.add('mvh-dr')
            if (drag.mode === 'orbit') {
              if (this.explore) { this.fly = null; this.goal.yaw -= dx * .0065; if (drag.type !== 'touch') this.goal.pitch = clamp(this.goal.pitch + dy * .0052, 15 * Math.PI / 180, 85 * Math.PI / 180) }
              // in the tour a drag only looks around a little (yaw, and pitch for a mouse); it springs back once the page scrolls on
              else { this.offRel = false; this.offY = clamp(this.offY - dx * .0065, -.6, .6); if (drag.type === 'mouse') this.offP = clamp(this.offP + dy * .0052, -.25, .25) }
            }
            else if (drag.mode === 'crown') { this.windAcc += Math.abs(dx); while (this.windAcc > 14) { this.windAcc -= 14; this.windTooth() } }
            else if (drag.mode === 'set') { const a = this.dialAng(ev); if (a !== null && drag.ang !== null) { let d = a - drag.ang; d = Math.atan2(Math.sin(d), Math.cos(d)); this.Dset += d / (Math.PI * 2) * 3600 } drag.ang = a }
          }
        }
        this.kick()
      })
      const up = ev => {
        pts.delete(ev.pointerId); if (pts.size < 2) pinch = null; cv.classList.remove('mvh-dr'); const d = drag; drag = null; this.dragging = false; if (!d || this.dead) return
        this.offY0 = window.scrollY
        if (d.mode === 'set' && this.lock && this.lock.until === Infinity) this.lock = { p: this.lock.p, until: performance.now() / 1000 + 1.5 }
        if (ev.type === 'pointercancel') return
        if (d.m < 6) { x3ndc(cv, ev, this.ndc); const h = this.raycast(); if (d.type === 'touch' && h && this.explore) { this.tapP = h.p.clone() } this.clickPart(h) } this.kick()
      }
      on(cv, 'pointerup', up); on(cv, 'pointercancel', up)
      on(cv, 'pointerleave', () => { this.over = false; x3tip(E.tip); this.setHover(null); this.kick() })
      // in the tour the wheel belongs to the page (no preventDefault, so it scrolls); ctrl+wheel, a trackpad pinch, opens explore and zooms
      on(cv, 'wheel', ev => {
        if (!this.built || this.dead) return
        if (!this.explore) { if (!ev.ctrlKey) return; ev.preventDefault(); this.setExplore(true) }
        else if (ev.ctrlKey) ev.preventDefault()
        const dy = ev.deltaY * (ev.deltaMode === 1 ? 33 : ev.deltaMode === 2 ? 400 : 1) * (ev.ctrlKey ? 2 : 1); if (!dy) return
        const f = Math.pow(.78, -dy / 100); x3ndc(cv, ev, this.ndc); if (this.zoomBy(f)) { ev.preventDefault(); this.kick() }
      }, { passive: false })
      // stepping keys pressed inside the stage stop here, so the page's own (document-level) stepping never runs twice;
      // in the explore canvas they are swallowed and do nothing
      on(this.el, 'keydown', ev => {
        if (!this.built || this.dead || ev.defaultPrevented || ev.metaKey || ev.ctrlKey || ev.altKey || isField(ev.target)) return
        const k = ev.key, fwd = k === 'ArrowRight' || k === 'j' || k === 'J', back = k === 'ArrowLeft' || k === 'k' || k === 'K'; if (!fwd && !back) return
        ev.stopPropagation(); if (this.explore) return
        ev.preventDefault(); fire('onStep', fwd ? 1 : -1)
      })
      // W, H and L work in both modes (in the tour they never flip the movement); F flips and Esc leaves, in explore only
      on(document, 'keydown', ev => {
        if (!this.built || this.dead || ev.defaultPrevented || ev.metaKey || ev.ctrlKey || ev.altKey || isField(ev.target)) return
        const tg = ev.target, inStage = inUI(tg); if (!inStage && !this.vis) return
        if (tg && tg.tagName === 'BUTTON' && (ev.key === 'Enter' || ev.key === ' ')) return
        const k = (ev.key || '').toLowerCase()
        if (ev.key === 'Escape') { if (!this.explore) return; ev.preventDefault(); this.setExplore(false) }
        else if (k === 'f') { if (!this.explore) return; this.setFlip(this.flipT ? 0 : 1) }
        else if (k === 'w') { if (!ev.repeat) this.setWind(true, true) }
        else if (k === 'h') this.toggleHack({ stay: !this.explore, fire: true })
        else if (k === 'l') this.toggleLamp(!this.explore)
        else return
        this.kick()
      })
      // holding W winds; it stops when W comes up anywhere, when focus leaves the stage or when the window loses focus
      const unwind = () => { if (this.winding) this.setWind(false, true) }
      on(window, 'keyup', ev => { if (ev.key && ev.key.toLowerCase() === 'w') unwind() })
      on(window, 'blur', unwind)
      on(this.el, 'focusout', ev => { if (!inUI(ev.relatedTarget)) unwind() })
      if (ui !== root) on(ui, 'focusout', ev => { if (!inUI(ev.relatedTarget)) unwind() })
      on(E.flip, 'click', () => { if (this.explore) { this.setFlip(this.flipT ? 0 : 1); this.kick() } })
      on(E.lamp, 'click', () => { this.toggleLamp(!this.explore); this.kick() })
      on(E.run, 'click', () => { this.runUntil = performance.now() + 10000; this.sync(); this.kick() })
      const wb = E.wind; on(wb, 'pointerdown', ev => { ev.preventDefault(); this.setWind(true, true); try { wb.setPointerCapture(ev.pointerId) } catch (_) { } });
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(n => on(wb, n, () => this.setWind(false, true)))
      on(wb, 'keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); this.addTeeth(4) } })
      // a dragged-in look-around springs back after 40 px of page scroll (only read while there is an offset to release)
      on(window, 'scroll', () => { if (!this.dragging && !this.offRel && (this.offY || this.offP) && Math.abs(window.scrollY - (this.offY0 || 0)) > 40) { this.offRel = true; this.kick() } }, { passive: true })
    },
    raycast() {
      if (!this.built) return null; this.ray.setFromCamera(this.ndc, this.cam); const hs = this.ray.intersectObjects(this.prox, false)
      for (const h of hs) { let part = h.object.userData.part; if (!part) continue; if (this.flip > .5 && (part === 'plate' || part === 'barrel' || part === 'train' || part === 'balance' || part === 'regulator' || part === 'escapement' || part === 'jewels' || (part === 'screws' && h.object === this.scr)) && h.object.parent === this.mvG) continue; if (this.flip < .5 && h.object.parent === this.dialG) continue; return { part, p: h.point, uv: h.uv, o: h.object } }
      return null
    },
    dialAng(ev) { const T = this.T; x3ndc(this.cv, ev, this.ndc); this.ray.setFromCamera(this.ndc, this.cam); const n = new T.Vector3(0, 0, -1).applyQuaternion(this.mvG.getWorldQuaternion(new T.Quaternion())); const c = this.toW(0, 0, -2.6, this.flip); const pl = new T.Plane().setFromNormalAndCoplanarPoint(n, c); const p = new T.Vector3(); if (!this.ray.ray.intersectPlane(pl, p)) return null; this.mvG.worldToLocal(p); return Math.atan2(p.x, -p.y) },
    // explore zoom: the minimum is the artifact's 9 mm, or wherever a tour Detail shot left the camera if that is closer
    zoomBy(f) {
      if (!this.built || !this.explore) return false; const d0 = this.goal.dist, d1 = clamp(d0 * f, Math.min(this.minD, d0), Math.max(this.maxD, d0)); if (Math.abs(d1 - d0) < 1e-3) return false
      this.fly = null; const h = this.raycast()
      if (d1 < d0) { let p = h ? h.p : null; if (!p) { this.ray.setFromCamera(this.ndc, this.cam); p = new this.T.Vector3(); if (!this.ray.ray.intersectPlane(new this.T.Plane(new this.T.Vector3(0, 1, 0), -this.baseY), p)) p = this.goal.t.clone() } this.goal.t.lerp(p, 1 - d1 / d0) }
      else { const k = Math.min(1, (d1 - d0) / Math.max(.001, this.maxD - d0)); this.goal.t.lerp(this.home.t, k) }
      this.goal.dist = d1; return true
    },
    // the intro gives way to the take: with rejoin, a 0.6 s blend from wherever the opening had got to
    endIntro(rejoin) { if (!this.intro) return; this.intro = null; if (rejoin && !RM && !this.explore) this.startBlend(.6, 0) },
    // snapshot the camera as it is now (offsets folded in) and blend from it onto the tour; via 'jump' is the far-jump arc
    startBlend(dur, via) {
      const c = this.cur
      this.blend = { a: { yaw: c.yaw, pitch: c.pitch, dist: c.dist, ap: this.apNow || 1, side: this.flip > .5 ? 1 : 0, t: c.t.clone(), f: this.fpW ? this.fpW.clone() : c.t.clone() }, flip: this.flip, t: 0, dur, via }
      this.offY = this.offP = 0; this.offRel = false
    },
    // keep the tooltip inside the stage: flip it left of the cursor near the right edge
    placeTip() { const te = E.tip; if (te.hidden) return; if (te.textContent !== this.tipTx) { this.tipTx = te.textContent; this.tipW = te.offsetWidth } const W = this.cv.clientWidth, x = (this.m && this.m.x) || 0, tr = x + 28 + this.tipW > W - 8 ? `translate(${Math.round(Math.max(8, x - 14 - this.tipW) - x)}px,14px)` : ''; if (te.style.transform !== tr) te.style.transform = tr },
    tipFor(h) {
      if (!h) return ''; const k = h.part
      if (this.explore && this.hack && k === 'crown') return 'Crown · click to push it in'
      if (this.explore && this.hack && this.flip > .5 && (k === 'dial' || k === 'seconds' || k === 'sea' || k === 'date' || k === 'reserve')) return 'Dial · drag to set the hands'
      const m = MV_PART[k]; if (!m) return ''
      let s = m.tip || ''
      if (k === 'card' && h.uv) { const i = Math.floor(((1 - h.uv.y) * 1024 - 250) / 74), r = i >= 0 && i < 10 ? MILES[i] : null; if (r) s = `Service record · ${r.y} · ${r.t}` }
      const here = !this.explore && this.ts >= 1 && STOPS[this.ti] && STOPS[this.ti].id === m.stop
      return s && !here && this.pType !== 'touch' ? s + ' · click to go there' : s
    },
    // a part (or a line of the service card) takes the reader to its stop; from explore it rejoins the take first
    clickPart(h) {
      if (!h) return; const k = h.part
      if (this.explore && k === 'crown' && this.hack) { this.toggleHack({ fire: true }); return }
      const m = MV_PART[k]; if (!m || !m.stop) return
      let extra
      if (k === 'card' && h.uv) { const i = Math.floor(((1 - h.uv.y) * 1024 - 250) / 74); if (i >= 0 && i < 10 && i < MILES.length) extra = { row: i } }
      if (this.explore) this.setExplore(false)
      fire('onPick', m.stop, extra)
    },
    // ------------------------------------------------------------------ explore mode: free orbit over the same scene, the tour waiting underneath
    setExplore(on) {
      on = !!on; if (on === this.explore || !this.built || this.dead) return this.explore
      if (on) {
        this.intro = null; this.blend = null; this.explore = true; this.offY = this.offP = 0; this.offRel = false
        this.setPose(this.goal, this.cur); this.fly = null; this.lock = null; this.tapP = null
        this.flipT = this.flip > .5 ? 1 : 0; this.flipA = !RM && Math.abs(this.flip - this.flipT) > 1e-3 ? { from: this.flip, to: this.flipT, t: 0 } : null; if (RM) this.flip = this.flipT
        this.showCallout(false)
      } else {
        this.explore = false; this.fly = null; this.lock = null; this.tapP = null; this.flipA = null; this.P = this.Pt
        if (!RM) this.startBlend(.9, 0)
      }
      this.cvMode(); this.labels(); this.hint()
      root.classList.toggle('mvh-exploring', on)
      if (on) { try { E.cv.focus({ preventScroll: true }) } catch (_) { } }
      this.busyT = performance.now() / 1000; fire('onExplore', on); this.kick(); return on
    },
    // in the tour the canvas is decoration (the article carries the content); in explore it is the application that has focus
    cvMode() {
      const cv = E.cv, x = this.explore && !this.dead
      if (x) { cv.setAttribute('role', 'application'); cv.setAttribute('tabindex', '0'); cv.setAttribute('aria-label', CV_EXPLORE); cv.removeAttribute('aria-hidden'); cv.style.touchAction = 'none' }
      else { cv.removeAttribute('role'); cv.removeAttribute('aria-label'); cv.setAttribute('tabindex', '-1'); cv.setAttribute('aria-hidden', 'true'); cv.style.touchAction = '' }
    },
    showCallout(on) { if (on === this.coOn) return; this.coOn = on; E.callout.hidden = !on; E.callout.style.visibility = on ? '' : 'hidden' },
    flyTo(S, lock) { const pt = this.toW(S.p[0], S.p[1], S.p[2], S.side); const asp = this.W / Math.max(1, this.H); const dist = S.dist * (asp < 1 ? 1.45 : 1); this.flyPose({ yaw: S.yaw, pitch: S.pitch, dist: clamp(dist, this.minD, Math.max(this.maxD, dist)), t: pt }); if (lock) this.lock = { p: pt.clone(), until: performance.now() / 1000 + (RM ? 1.2 : 2.1) } },
    // explore flights only; every flight drops the last tap point, so once the lock runs out focus falls back to the shot's own target
    flyPose(b) {
      this.tapP = null; const a = { yaw: this.cur.yaw, pitch: this.cur.pitch, dist: this.cur.dist, t: this.cur.t.clone() }; let dy = b.yaw - a.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); const bb = { yaw: a.yaw + dy, pitch: b.pitch, dist: b.dist, t: b.t.clone() }
      this.setPose(this.goal, bb); if (RM) { this.setPose(this.cur, bb); this.fly = null } else this.fly = { a, b: bb, t: 0 }
    },
    // transient hints fall back to the mode's own line after a few seconds
    // data-base marks the mode's general instruction, which the page shows only on the arrival (and in explore mode);
    // a hint about what is happening right now (the countdown, the crown, the wind) always shows
    hint(s, ms) {
      unlater(this.hintT); this.hintT = 0; this.hintTmp = !!s; this.ffN = -1
      const txt = s || this.hintBase(); if (E.hint.textContent !== txt) E.hint.textContent = txt
      E.hint.toggleAttribute('data-base', !s)
      if (s && ms !== 0) this.hintT = later(() => { this.hintT = 0; this.hint() }, ms || 4500)
    },
    hintBase() { return this.explore ? (MV_TOUCH ? HINT_EXPLORE_TOUCH : HINT_EXPLORE) : RM ? HINT_RM : MV_TOUCH ? HINT_TOUCH : HINT_MOUSE },
    labels() { const f = this.flipT ? 'Show the bridges' : 'Show the dial', l = this.lampT ? 'Turn the lamp off' : 'Turn the lamp on'; if (E.flip.textContent !== f) E.flip.textContent = f; if (E.lamp.textContent !== l) E.lamp.textContent = l },
    // flip about the 3-9 axis (explore only; in the tour the evaluator scrubs it)
    setFlip(v) { if (v === this.flipT) return; this.flipT = v; this.labels(); if (RM) { this.flip = v; this.flipA = null } else this.flipA = { from: this.flip, to: v, t: 0 } },
    dialShot() { this.flyTo({ p: [0, 0, -2.4], yaw: 0, pitch: 1.2, dist: 60, side: 1 }) },
    setWind(on, user) {
      on = !!on; if (on === this.winding) return; this.winding = on; E.wind.classList.toggle('mvh-on', on)
      if (on) { this.windTooth(); this.windClock = 0; if (RM) this.rmWind() }
      if (user) fire('onInstrument', 'wind', on)
      this.busyT = performance.now() / 1000; this.kick()
    },
    // reduced motion keeps the loop idle, so a held wind steps the reserve hand in visible increments from a timer
    rmWind() { unlater(this.rmWT); this.rmWT = later(() => { this.rmWT = 0; if (!this.winding || this.dead) return; if (!this.running) { this.windTooth(); this.windTooth(); this.kick() } this.rmWind() }, 200) },
    addTeeth(n) { for (let i = 0; i < n; i++) this.windTooth(); this.busyT = performance.now() / 1000; this.kick() },
    windTooth() {
      if (this.hack) { this.hint('Push the crown in to wind it'); return } if (this.wind >= .999) { this.judder = .5; this.hint('Fully wound · the crown stops'); return }
      this.teeth++; this.wind = Math.min(1, this.wind + .012); this.clickT = 0; this.crownSpin = (this.crownSpin || 0) + .5; if (this.wind >= .999) { this.judder = .5; this.hint('Fully wound · the crown stops') } else this.hint(`Winding · ${Math.round(this.wind * 100)}%`)
    },
    // the crown pulled out: the stop lever swings onto the balance and the train freezes. stay (always, in the tour) keeps the movement
    // where it is; explore turns it to the dial so the hands can be set
    toggleHack(o) {
      o = o || {}; this.hack = this.hack ? 0 : 1; this.brakeStop = this.hack ? this.ti : -1
      this.updHack(1, o.stay); this.busyT = performance.now() / 1000; if (o.fire) fire('onInstrument', 'brake', !!this.hack); this.kick()
    },
    updHack(msg, stay) {
      const now = performance.now() / 1000
      if (this.hack) {
        this.thFreeze = this.th || 0; this.Dset = this.dispD !== undefined ? this.dispD : this.realD(); this.sweep = null
        if (msg) {
          if (stay) this.hint('Crown pulled · the balance is stopped', 6000)
          else { this.hint(`Crown pulled · the balance is stopped · drag on the dial to set the hands · ${MV_TOUCH ? 'tap the crown to push it in' : 'H pushes it in'}`, 9000); if (!this.flipT) { this.setFlip(1); this.dialShot() } this.lock = { p: this.toW(0, 0, -2.4, 1), until: now + 2.2 } }
        }
      }
      else if (msg) { this.sweep = { from: this.Dset, t0: now }; this.hint('Crown pushed in · the hands sweep back to Orange County time') }
    },
    toggleLamp(stay) {
      this.lampT = this.lampT ? 0 : 1; this.labels(); const now = performance.now() / 1000; this.busyT = now
      if (!this.lampT) {
        this.lumeT0 = now
        if (!stay) { if (!this.flipT) { this.setFlip(1); this.dialShot() } this.lock = { p: this.toW(0, 0, -2.4, 1), until: now + 3 } }
        this.hint(stay && this.flip < .5 ? 'Lamp off' : 'Lamp off · the lume glows and fades over a minute', 6000); if (RM) this.lamp = 0
      }
      else { this.lumeBase = this.lumeNow || 0; this.lumeT0 = -1e9; this.lumeOnT = now; this.hint(); if (RM) this.lamp = 1 }
    },
    // Orange County seconds on a 12 h dial, from the wall clock
    realD() { return (((Date.now() / 1000 + this.ocOff) % 43200) + 43200) % 43200 },
    setHover(k) { if (k === this.hov) return; this.hov = k; this.swT = 0 },
    // one pass of the gilt sweep across a part's finished metals (the paper props pulse, the rubies warm)
    sweepPart(part, t0) { if (RM || !part) return; this.sweeps.push({ part, t0: t0 === undefined ? performance.now() / 1000 : t0 }); this.busyT = performance.now() / 1000 },
    // per frame: the hovered part repeats its sweep, queued passes run once; returns the paper and ruby pulses
    sweepFrame(now, dt) {
      const act = this.swAct || (this.swAct = new Map()); act.clear(); let paper = 0, jew = 0
      if (this.hov) { this.swT += dt; const ph = this.swT / .8; if (ph < 1) act.set(this.hov, [ph, RM ? 0 : 1]) }
      for (let i = this.sweeps.length - 1; i >= 0; i--) {
        const s = this.sweeps[i], ph = (now - s.t0) / .8; if (ph < 0) continue; if (ph > 1) { this.sweeps.splice(i, 1); continue }
        if (s.part === 'cert' || s.part === 'card') paper = Math.max(paper, Math.sin(Math.PI * ph)); else if (s.part === 'jewels') jew = Math.max(jew, Math.sin(Math.PI * ph)); else if (!act.has(s.part)) act.set(s.part, [ph, 1])
      }
      for (const k of this.swOn) if (!act.has(k)) for (const m of this.partMats[k] || []) m.userData.u.uSw.value.y = 0
      this.swOn.clear()
      for (const [k, v] of act) { const ms = this.partMats[k]; if (!ms) continue; for (const m of ms) { const u = m.userData.u.uSw.value; u.x = v[0]; u.y = v[1] } this.swOn.add(k) }
      return [paper, jew]
    },
    // ------------------------------------------------------------------ the take: key poses, the evaluator and the tour API
    camOf(k) { const s = STOPS[k]; return (s && MV_CAM[s.id]) || MV_CAM.top },
    sideOf(k) { const r = this.refs[this.camOf(k).cam]; return r && r.kind === 'shot' ? (r.S.side || 0) : 0 },
    // the panel side as a view-offset sign: a panel on the left pushes the subject right
    // (the arrival's H1, subline and doors sit at the lower left, so the opening frame's subject moves right as well)
    sideX(k) { if (k < 0) return 0; if (k === 0) return -.86; const s = STOPS[k] && STOPS[k].side; return s === 'left' ? -1 : s === 'right' ? 1 : 0 },
    // a centred caption (the chapter openers) parks across the top of the frame, so the subject sits a little lower
    cenY(k) { return k > 0 && STOPS[k] && STOPS[k].side === 'center' ? 1 : 0 },
    // a shot's own vertical nudge (MV_CAM oy, a share of the frame height; up is positive)
    oyOf(k) { return k > 0 ? +this.camOf(k).oy || 0 : 0 },
    // a key pose: shot refs are movement-local and follow the flip as it is now (or a given side, for at()), bench refs are world
    resolve(ref, out, side) {
      const r = this.refs[ref] || this.refs['bench:home'] || { kind: 'bench', S: MV_BENCH.home }, S = r.S, tall = this.W / Math.max(1, this.H) < 1
      if (r.kind === 'shot') {
        const p = tall && S.pPhone ? S.pPhone : S.p
        if (side === undefined) { out.t.set(p[0], p[1], p[2]); this.mvG.localToWorld(out.t) } else out.t.copy(this.toW(p[0], p[1], p[2], side))
        out.dist = tall ? (S.distPhone || S.dist * 1.45) : S.dist; out.side = S.side || 0
      } else if (S.home) { out.t.copy(this.home.t); out.dist = this.home.dist; out.side = 0 }
      else { out.t.copy(r.tv); out.dist = tall ? (S.distPhone || S.dist * 1.45) : S.dist; out.side = 0 }
      out.f.copy(out.t); out.yaw = S.yaw !== undefined ? S.yaw : this.home.yaw; out.pitch = S.pitch !== undefined ? S.pitch : this.home.pitch; out.ap = S.ap || 1
      return out
    },
    lerpPose(a, b, e, out) {
      let dy = b.yaw - a.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); out.yaw = a.yaw + dy * e; out.pitch = lerp(a.pitch, b.pitch, e)
      out.dist = Math.exp(lerp(Math.log(a.dist), Math.log(b.dist), e)); out.t.lerpVectors(a.t, b.t, e); out.f.lerpVectors(a.f, b.f, e); out.ap = lerp(a.ap, b.ap, e); out.side = e < .5 ? a.side : b.side
      return out
    },
    // travel: the distance pulls out to dVia mid-move (never less than via, 75 between sides, 15% beyond the farther end)
    viaLerp(a, b, e, via, differ, out) {
      const m = Math.max(a.dist, b.dist), dv = Math.max(via || 0, differ ? 75 : 0, 1.15 * m)
      this.lerpPose(a, b, e, out); out.dist = Math.exp(lerp(Math.log(a.dist), Math.log(b.dist), e) + Math.sin(Math.PI * e) * Math.max(0, Math.log(dv / m)))
      return out
    },
    // the hold at stop k with detail progress q: Part pose, pushed into the Detail (or crept closer), eased toward the brake pose while braked
    holdPose(k, q, out, side) {
      const C = this.camOf(k), Z = this.pz; this.resolve(C.cam, out, side)
      if (C.detail) this.lerpPose(out, this.resolve(C.detail, Z.D, side), ease3(clamp(q, 0, 1)), out)
      else if (!RM) out.dist *= 1 - (C.creep !== undefined ? C.creep : .05) * clamp(q, 0, 1)
      if (C.brake && this.brakeK > 1e-4) this.lerpPose(out, this.resolve(C.brake, Z.K, side), this.brakeK, out)
      return out
    },
    // the flip the take wants at P: a key's side while holding, scrubbed between .3 and .7 of a move between sides
    flipAt(P) {
      const Pm = clamp(P, 0, 2 * NS - 1); let k = Math.floor(Pm / 2), r = Pm - 2 * k; if (k >= NS) { k = NS - 1; r = 1 }
      if (r <= 1) return this.sideOf(k)
      return lerp(this.sideOf(k), this.sideOf(k + 1), smooth(.3, .7, ease3(r - 1)))
    },
    // the pose at P, plus what the frame needs alongside it (hold, stop, panel side, lamp and glow weights)
    evalAt(P, out) {
      const Z = this.pz, Pm = clamp(P, 0, 2 * NS - 1); let k = Math.floor(Pm / 2), r = Pm - 2 * k; if (k >= NS) { k = NS - 1; r = 1 }
      const lampOf = j => this.camOf(j).lamp === 'bench' ? 1 : 0, glowOf = j => this.camOf(j).glow === 'jewels' ? 1 : 0, keyOf = j => this.camOf(j).key ? 1 : 0
      if (r <= 1) { this.holdPose(k, r, out); out.hold = true; out.k = k; out.e = 1; out.sideX = this.sideX(k); out.cenY = this.cenY(k); out.oy = this.oyOf(k); out.lampW = lampOf(k); out.glow = glowOf(k); out.keyW = keyOf(k); out.key = this.camOf(k).key || null; return out }
      const e = ease3(r - 1), C = this.camOf(k + 1)
      this.holdPose(k, 1, Z.A); this.holdPose(k + 1, 0, Z.B)
      this.viaLerp(Z.A, Z.B, e, C.via !== undefined ? C.via : 45, Z.A.side !== Z.B.side, out); out.t.y += (C.lift || 0) * Math.sin(Math.PI * e)
      out.hold = false; out.k = k + 1; out.e = e; out.sideX = lerp(this.sideX(k), this.sideX(k + 1), e); out.cenY = lerp(this.cenY(k), this.cenY(k + 1), e); out.oy = lerp(this.oyOf(k), this.oyOf(k + 1), e); out.lampW = lerp(lampOf(k), lampOf(k + 1), e); out.glow = lerp(glowOf(k), glowOf(k + 1), e)
      out.keyW = lerp(keyOf(k), keyOf(k + 1), e); out.key = this.camOf(k).key || this.camOf(k + 1).key || null
      return out
    },
    // tour.set({i, s, q}, {jump}): i is the stop whose band the reading line is in, s the breath progress into it, q the detail progress
    tourSet(st, o) {
      st = st || {}; const i = clamp(Math.round(+st.i || 0), 0, NS - 1), s = st.s == null ? 1 : clamp(+st.s || 0, 0, 1), q = clamp(+st.q || 0, 0, 1)
      let Pt = s < 1 && i > 0 ? 2 * (i - 1) + 1 + s : 2 * i + q; Pt = clamp(Pt, 0, 2 * NS - 1); if (RM) Pt = Math.round(Pt)
      const pi = this.ti, ps = this.ts; this.ti = i; this.ts = s
      // a breath beginning lets a dragged-in look-around spring back
      if (s < 1 && (ps >= 1 || i !== pi)) this.offRel = true
      // the brake lets go once the reader moves on to another stop (and the page hears about it, to reset its button)
      if (this.built && this.hack && this.brakeStop >= 0 && i !== this.brakeStop) this.toggleHack({ stay: true, fire: true })
      if (!this.built) { this.Pt = this.P = Pt; return }
      if (Pt !== this.Pt) { this.busyT = performance.now() / 1000; this.idle = false }
      if (this.explore) { this.Pt = this.P = Pt; return }
      const jump = !!(o && o.jump) && Math.abs(Pt - this.P) > .5
      if (this.intro && (Pt > 1.001 || jump)) this.endIntro(!jump)
      this.Pt = Pt
      if (RM) { this.P = Pt; this.blend = null }
      else if (jump) { this.startBlend(1.1, 'jump'); this.P = Pt }
      this.kick()
    },
    // tour.at(): the tour's state now; tour.at(i): stop i's Part pose (for tests and tooling)
    at(i) {
      if (i === undefined) { const k = Math.floor(clamp(this.P, 0, 2 * NS - 1) / 2), r = this.P - 2 * k; return { P: this.P, U: r <= 1 ? k : k + (r - 1), q: r <= 1 ? r : 0, i: this.ti, s: this.ts, stop: STOPS[this.ti] && STOPS[this.ti].id, explore: this.explore, flip: this.flip, blending: !!this.blend, intro: !!this.intro } }
      const k = stopIdx(i); if (k < 0 || !this.built) return null; const side = this.sideOf(k), p = this.holdPose(k, 0, { yaw: 0, pitch: 0, dist: 1, ap: 1, side: 0, t: new this.T.Vector3(), f: new this.T.Vector3() }, side)
      return { i: k, id: STOPS[k].id, cam: this.camOf(k).cam, detail: this.camOf(k).detail || null, side, yaw: p.yaw, pitch: p.pitch, dist: p.dist, ap: p.ap, t: p.t.toArray() }
    },
    instrument(name, on) {
      if (!this.built || this.dead) return false
      if (name === 'brake') { if (!!on !== !!this.hack) this.toggleHack({ stay: !this.explore }); return !!this.hack }
      if (name === 'wind') { if (typeof on === 'number') { this.addTeeth(Math.max(0, Math.round(on))); return this.winding } this.setWind(on); return this.winding }
      return false
    },
    // the lens roll call: each lens stop's part catches the light in turn, one every 0.45 s
    setLens(ids) {
      this.lens = ids && ids.length ? ids.slice() : null; const now = performance.now() / 1000
      this.sweeps = (this.sweeps || []).filter(s => s.t0 <= now)
      if (!this.built || this.dead || RM || !this.lens) return
      let n = 0; for (const id of this.lens) { const s = STOPS[SIDX[id]]; if (s && s.part) this.sweepPart(s.part, now + .2 + n++ * .45) }
      this.kick()
    },
    // ------------------------------------------------------------------ resize / frame
    resize() {
      if (this.dead || !this.built) return; const b = this.cv.getBoundingClientRect(); this.W = Math.max(1, b.width); this.H = Math.max(1, b.height)
      const dpr = this.pixelRatio(); this.dpr = dpr; this.r.setPixelRatio(dpr); this.r.setSize(this.W, this.H, false)
      const mob = this.W < 600, asp = this.W / this.H; this.cam.aspect = asp; this.cam.fov = mob ? 40 : 30; this.cam.updateProjectionMatrix()
      const pw = Math.round(this.W * dpr), ph = Math.round(this.H * dpr), hw = Math.max(1, pw >> 1), hh = Math.max(1, ph >> 1); this.rt.setSize(pw, ph); this.rtH.setSize(hw, hh); this.rtD1.setSize(hw, hh); this.rtD2.setSize(hw, hh)
      this.comp.setPixelRatio(dpr); this.comp.setSize(this.W, this.H)
      this.gq.material.uniforms.uRes.value.set(pw, ph); this.fq.material.uniforms.uH.value.set(hw, hh); this.dof.uniforms.uRes.value.set(pw, ph); this.dof.uniforms.uH.value.set(hw, hh)
      this.fxaa.uniforms.resolution.value.set(1 / pw, 1 / ph); this.jewM.uniforms.uRes.value.set(pw, ph)
      if (mob !== this.mobile) { this.mobile = mob; this.gq.material.defines.TAPS = mob ? 24 : 48; this.gq.material.needsUpdate = true }
      // the opening frame pulls back on tall screens; the tour re-evaluates every pose from it on the next frame
      const md = (asp < .8 ? 140 : asp < 1.2 ? 110 : 82) * CAP.fit; this.maxD = md; this.home.dist = md
      // phone landscape: the panels take the left of the screen, so the subject moves right and the vertical offset is off
      this.land = mm('(max-height: 500px) and (orientation: landscape)')
    },
    // device pixels per CSS pixel for the render: the 1.5 cap, then the pixel budget, then the adaptive step-down
    pixelRatio() {
      let d = Math.min(window.devicePixelRatio || 1, CAP.dpr)
      if (CAP.budget) d = Math.min(d, Math.sqrt(CAP.budget / (this.W * this.H)))
      return Math.max(.5, d * this.qs)
    },
    // a GPU that can't hold about 55 fps at the budgeted size steps the resolution down by a fifth, at most twice per visit
    // (median of 48 frame intervals, skipping the frames right after a start, a resize or a step, which carry upload hitches).
    // Two steps, because a browser that caps rAF at 30 fps (Low Power Mode) looks the same as a slow GPU from here.
    perf(ms) {
      const P = this.pf; if (!P || this.qs <= .65) return
      if (P.skip > 0) { P.skip--; return }
      P.a.push(ms); if (P.a.length < 48) return
      const a = P.a.sort((x, y) => x - y), med = a[a.length >> 1]; P.a = []
      if (med > 18.5) { this.qs = Math.max(.64, this.qs * .8); P.skip = 45; this.resize() }
    },
    // dial up or bridges up: the lift and turn about the 3-9 axis, the dial shown from .04, the bridge side culled from .96
    applyFlip() {
      this.flipG.rotation.x = this.flip * Math.PI; this.flipG.position.y = this.baseY + 13 * Math.sin(Math.PI * clamp(this.flip, 0, 1)); this.dialG.visible = this.flip > .04
      const bs = this.flip < .96; if (bs !== this.bsVis) { this.bsVis = bs; for (const o of this.bridgeSide) o.visible = bs }
      this.flipG.updateMatrixWorld(true)
    },
    frame(dt, t) {
      if (this.dead || !this.built || !this.W) return; const now = performance.now() / 1000, X = this.tmp, Z = this.pz; this.fc++
      const c = this.cur, still = RM && !this.running; let ift = null, introE = 1, pose = null, src = null, holding = false
      this.brakeK = still ? this.hack : lerp(this.brakeK, this.hack, 1 - Math.exp(-dt * 5)); if (Math.abs(this.brakeK - this.hack) < 1e-3) this.brakeK = this.hack
      // ---- camera
      if (this.explore) {
        // free orbit, as the artifact had it: flights, damping toward the goal, the F flip
        if (this.fly) {
          const f = this.fly; f.t += dt / .9; const u = Math.min(1, f.t), e = ease3(u)
          c.yaw = lerp(f.a.yaw, f.b.yaw, e); c.pitch = lerp(f.a.pitch, f.b.pitch, e); c.dist = Math.exp(lerp(Math.log(f.a.dist), Math.log(f.b.dist), e)); c.t.lerpVectors(f.a.t, f.b.t, e); if (u >= 1) this.fly = null
        }
        else { const k = still ? 1 : 1 - Math.exp(-dt * 9); const g = this.goal; c.yaw = lerp(c.yaw, g.yaw, k); c.pitch = lerp(c.pitch, g.pitch, k); c.dist = Math.exp(lerp(Math.log(c.dist), Math.log(g.dist), k)); c.t.lerp(g.t, k) }
        if (this.flipA) { const f = this.flipA; f.t += dt / .9; const u = Math.min(1, f.t); this.flip = lerp(f.from, f.to, ease3(u)); if (u >= 1) this.flipA = null }
        this.applyFlip()
      } else {
        // the take: smooth the place in it, set the flip, then evaluate the pose with the movement where it now is
        if (RM) this.P = this.Pt; else { this.P = lerp(this.P, this.Pt, 1 - Math.exp(-dt * 10)); if (Math.abs(this.P - this.Pt) < 1e-4) this.P = this.Pt }
        const bl = this.blend; let eb = 1; if (bl) { bl.t += dt; eb = ease3(Math.min(1, bl.t / bl.dur)) }
        const fT = this.flipAt(this.P)
        this.flip = this.intro ? 0 : bl ? lerp(bl.flip, fT, smooth(.3, .7, eb)) : fT; this.flipT = this.flip > .5 ? 1 : 0; this.flipA = null
        this.applyFlip()
        const it = this.intro
        if (it) {
          // the opening: low on a timing screw, then the arcing pull back onto the home frame (which is the first hold)
          it.t += dt; const a = it.a, b = this.home
          const ip = tt => { const hold = a.dist * (1 - .04 * smooth(0, 1, tt)), u = smooth(1, 4.2, tt), e = ease3(u); return { e, yaw: lerp(a.yaw, b.yaw, e), pitch: lerp(a.pitch, b.pitch, e), dist: Math.exp(lerp(Math.log(hold), Math.log(b.dist), e)) } }
          const ps = ip(it.t); c.yaw = ps.yaw; c.pitch = ps.pitch; c.dist = ps.dist; c.t.lerpVectors(a.t, b.t, ps.e); this.setPose(this.goal, c); introE = ps.e
          // focus trails the camera target by .4 s so the rack is visible
          ift = X.f.lerpVectors(a.t, b.t, ip(Math.max(0, it.t - .4)).e)
          if (it.t > 4.3) this.intro = null
        } else {
          pose = this.evalAt(this.P, Z.E); src = pose
          if (bl) src = this.viaLerp(bl.a, pose, eb, bl.via === 'jump' ? 45 : 0, bl.via === 'jump' && bl.a.side !== (fT > .5 ? 1 : 0), Z.O)
          if (bl && bl.t >= bl.dur) this.blend = null
          // a dragged-in look-around rides on top of the take and springs back once released
          if (this.offRel && !this.dragging) { const k = RM ? 1 : 1 - Math.exp(-dt * 3); this.offY = lerp(this.offY, 0, k); this.offP = lerp(this.offP, 0, k); if (Math.abs(this.offY) + Math.abs(this.offP) < 1e-3) { this.offY = this.offP = 0; this.offRel = false } }
          c.yaw = src.yaw + this.offY; c.pitch = clamp(src.pitch + this.offP, .06, 1.5); c.dist = src.dist; c.t.copy(src.t); this.setPose(this.goal, c)
          holding = pose.hold && !this.blend
        }
      }
      const cp = Math.cos(c.pitch); this.cam.position.set(c.t.x + c.dist * cp * Math.sin(c.yaw), c.t.y + c.dist * Math.sin(c.pitch), c.t.z + c.dist * cp * Math.cos(c.yaw)); this.cam.lookAt(c.t)
      // view offset: the subject sits opposite the panel on desktop, in the top of the frame on phones, right of the panels in phone landscape
      let vxT = 0, vyT = 0
      if (!this.explore) { if (this.land) vxT = -.23; else if (this.mobile) vyT = .22; else { vxT = .14 * (pose ? pose.sideX : 0); vyT = pose ? (pose.oy || 0) - .12 * (pose.cenY || 0) : 0 } vxT *= introE; vyT *= introE }
      const vk = still || this.intro ? 1 : 1 - Math.exp(-dt * 6); this.vx = lerp(this.vx, vxT, vk); this.vy = lerp(this.vy, vyT, vk)
      if (Math.abs(this.vx) > .001 || Math.abs(this.vy) > .001) this.cam.setViewOffset(this.W, this.H, this.W * this.vx, this.H * this.vy, this.W, this.H); else if (this.cam.view && this.cam.view.enabled) this.cam.clearViewOffset()
      // the tour can come closer than the explore minimum (the stud is 7 mm away), so the near plane follows the distance
      this.cam.near = Math.max(.3, c.dist * .04); this.cam.far = 2400; this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld()
      this.simulate(dt, now)
      // ---- hover: raycast every other frame, only while the tour holds at a stop (or while exploring)
      const canHover = this.explore || (holding && !this.intro && !PLATES)
      if (this.fc % 2 === 0 || !this.running) {
        const h = canHover && this.over && this.pType !== 'touch' ? this.raycast() : null; this.hp = h ? h.p.clone() : null
        const k = h ? h.part : null; this.hk = k; const tip = this.tipFor(h)
        const pick = !!(h && MV_PART[k] && MV_PART[k].stop); if (pick !== this.pick) { this.pick = pick; this.cv.classList.toggle('mvh-pt', pick) }
        x3tip(E.tip, this.over && tip ? tip : '', this.m || { x: 0, y: 0 }); this.placeTip(); this.setHover(MV_PART[k] ? k : null); this.hovProp = k === 'card' || k === 'cert' ? k : null
      }
      // a stop's part catches the light once as the take arrives on it
      const ak = holding && !this.explore ? pose.k : -1
      if (ak !== this.arrK) { this.arrK = ak; if (ak >= 0 && STOPS[ak].part) this.sweepPart(STOPS[ak].part, now) }
      const [paperP, jewP] = this.sweepFrame(now, dt)
      this.jewM.uniforms.uHov.value = Math.max(this.hov === 'jewels' ? 1 : 0, pose && !this.explore ? pose.glow : 0, jewP)
      this.pg = lerp(this.pg || 0, this.hovProp ? 1 : 0, still ? 1 : 1 - Math.exp(-dt * 8)); const pgv = Math.max(this.pg, paperP * .85); this.paperM.emissive.setRGB(.05 * pgv, .042 * pgv, .03 * pgv)
      // ---- focus and aperture
      let fp; const onMv = this.hk && (MV_PART[this.hk] || this.hk === 'dial' || this.hk === 'plate' || this.hk === 'case')
      if (ift) fp = ift
      else if (this.explore) {
        if (this.lock && now < this.lock.until) fp = this.lock.p
        else if ((this.hack || this.lampT === 0) && this.flipT === 1 && !onMv) fp = this.toW(0, 0, -2.4, 1)
        else if (this.hp) fp = this.hp; else if (this.tapP) fp = this.tapP; else fp = c.t
      }
      // in the tour focus sits on the evaluated focus point, unless a part is hovered while holding
      else fp = holding && this.hp && this.hk && MV_PART[this.hk] ? this.hp : src ? src.f : c.t
      this.fpW.copy(fp)
      const fv = X.v.copy(fp).applyMatrix4(this.cam.matrixWorldInverse); const fz = Math.max(this.cam.near * 1.5, -fv.z)
      this.fz = still || this.fzSnap ? fz : lerp(this.fz, fz, 1 - Math.exp(-dt / .05)); this.fzSnap = false
      const H = this.H * this.dpr
      // the take carries its own aperture (the Detail shots stop down); exploring opens back up
      if (this.explore || !src) this.apF = still ? 1 : lerp(this.apF, 1, 1 - Math.exp(-dt * 3)); else this.apF = src.ap; this.apNow = this.apF
      const ap = .05 * H * Math.pow(82 / clamp(c.dist, 6, 200), .55) * (this.mobile ? .8 : 1) * this.apF, mr = Math.min(.026 * H, 44)
      for (const u of [this.dof.uniforms, this.gq.material.uniforms]) { u.uFocus.value = this.fz; u.uNear.value = this.cam.near; u.uFar.value = this.cam.far; u.uAp.value = ap; u.uMaxR.value = mr }
      // ---- lamp: on or off, and out over the bench with the camera at the bench stops
      const lk = still ? 1 : 1 - Math.exp(-dt * 5); this.lamp = lerp(this.lamp, this.lampT, lk)
      this.spot.intensity = 2.1 * this.lamp * (1 + .5 * (pose && !this.explore && pose.key ? pose.keyW || 0 : 0)); this.rim.intensity = .12 + .43 * this.lamp
      if (pose && !this.explore) {
        const sp = this.spot, d = this.spotDef, w = pose.lampW, tt = pose.t, k3 = still ? 1 : 1 - Math.exp(-dt * 3)
        // a stop with its own key light pulls the lamp round to it (blended over the move in and out)
        const kk = pose.key && pose.keyW > 0 ? pose.key : null, kw = kk ? pose.keyW : 0
        X.s.set(tt.x * .5, 6, tt.z * .5).lerp(d.t, 1 - w); if (kk) X.s.lerp(X.v.set(kk.t[0], kk.t[1], kk.t[2]), kw); sp.target.position.lerp(X.s, k3)
        X.s.set(d.p.x + tt.x * .5 * w, d.p.y, d.p.z + tt.z * .5 * w); if (kk) X.s.lerp(X.v.set(kk.p[0], kk.p[1], kk.p[2]), kw); sp.position.lerp(X.s, k3)
        sp.angle = lerp(sp.angle, lerp(lerp(.42, .5, w), kk && kk.angle ? kk.angle : lerp(.42, .5, w), kw), k3)
      }
      const em = .1 + .9 * this.lamp; for (const m of this.envMats) m.envMapIntensity = m.userData.env * em
      this.jewM.uniforms.uLamp.value = this.lamp; this.jewM.uniforms.uLP.value.copy(this.spot.position)
      // lume: charged by the lamp, glows when it is off and fades over about a minute
      let lu; if (this.lampT === 0) { const s = now - this.lumeT0; lu = Math.max(this.lumeBase, 1) * Math.exp(-s / 24) } else { lu = this.lumeBase * Math.exp(-(now - (this.lumeOnT || now)) / 40) }
      this.lumeNow = lu; this.lumeM.emissiveIntensity = lu * (.25 + 2.6 * (1 - this.lamp))
      this.grade.uniforms.uT.value = t; this.grade.uniforms.uExp.value = .9 + .1 * smooth(10, 55, c.dist)
      // ---- the callout: the held stop's label, pinned to its focus point (the only per-frame DOM write)
      // pinned to the Part pose's point, the part the label names, so it never sits on an engraving the Detail shot is reading
      // (no label for a stop a lens has folded down to a line, or while the brake pose looks away from the part)
      const ck = holding && !this.explore && !PLATES && this.W >= 600 && STOPS[pose.k].callout && (!this.lens || this.lens.includes(STOPS[pose.k].id)) && this.brakeK < .02 ? pose.k : -1
      if (ck >= 0) {
        const C = this.camOf(ck), r = this.refs[C.cam]
        if (C.co) { X.s.set(C.co[0], C.co[1], C.co[2]); if (r && r.kind === 'shot') this.mvG.localToWorld(X.s) } else X.s.copy(this.resolve(C.cam, Z.C).f)
        const v = X.s.project(this.cam), vis = v.z > -1 && v.z < 1 && Math.abs(v.x) <= .98 && Math.abs(v.y) <= .98
        let show = vis
        if (vis) {
          // (the label's width is read once per stop, on its first frame on screen; until then it is estimated from its length)
          if (ck !== this.coK) { this.coK = ck; calloutLabel.textContent = STOPS[ck].callout; this.coW = STOPS[ck].callout.length * 8.7 + 18; this.coWk = -1; E.callout.toggleAttribute('data-up', !!this.camOf(ck).coUp) }
          else if (this.coWk !== ck && !E.callout.hidden) { this.coWk = ck; this.coW = calloutLabel.offsetWidth || this.coW }
          const px = Math.round((v.x + 1) * .5 * this.W * 2) / 2, py = Math.round((1 - v.y) * .5 * this.H * 2) / 2
          // the label reads to the reticle's right unless that would run it into a right-hand panel or off the frame; then
          // it reads to the left, unless that would run it into a left-hand panel (data-flip lets the page's CSS swap it,
          // written only on change). The panel box is the page's: 24 px in, the rail's 44 px, clamp(460px, 39vw, 580px) wide.
          const sd = STOPS[ck].side, pw = clamp(.39 * this.W, 460, 580), lw = (this.coW || 220) + 16
          const lim = sd === 'right' ? this.W - 68 - pw - 16 : this.W - 16, minL = sd === 'left' ? 24 + pw + 16 : 16
          let fl = this.camOf(ck).coL || px + lw > lim; if (fl && px - lw < minL) fl = false
          // The page's own boxes decide the rest (the controls sit over the article, so nothing would hide the callout):
          // a panel or a title card over the point hides it, since the reticle would point at nothing the reader can see;
          // one over the label alone sends the label to the other side, and with both sides covered the callout waits.
          if (covered) {
            const cw = this.coW || 220, ly = py - (this.camOf(ck).coUp ? 36 : 12)
            const side = f => covered(f ? px - 16 - cw : px + 16, ly, cw, 26), fits = f => (f ? px - lw >= 16 : px + lw <= this.W - 16)
            if (covered(px - 10, py - 10, 20, 26)) show = false
            else if (side(fl)) { if (fits(!fl) && !side(!fl)) fl = !fl; else show = false }
          }
          if (show) {
            if (px !== this.coX || py !== this.coY) { this.coX = px; this.coY = py; E.callout.style.transform = `translate3d(${px}px,${py}px,0)` }
            if (fl !== this.coFl) { this.coFl = fl; E.callout.toggleAttribute('data-flip', fl) }
          }
        }
        this.showCallout(show)
      } else this.showCallout(false)
      // ---- the FranFunnel countdown: while its stop holds, the hint counts to the next 60 s sweep
      const ff = !RM && !this.explore && !this.hintTmp && holding && STOPS[pose.k].id === 'franfunnel'
      if (ff) { const n = Math.max(1, Math.ceil(60 - ((this.Dm || 0) % 60) - 1e-6)); if (n !== this.ffN) { if (this.ffN < 0) E.hint.removeAttribute('data-base'); this.ffN = n; E.hint.textContent = `Next sweep in ${n} s` } }
      else if (this.ffN >= 0) { this.ffN = -1; if (!this.hintTmp) this.hint() }
      if (RM && this.runUntil && now * 1000 > this.runUntil) { this.runUntil = 0; this.sync() }
      // ---- idle: holding still for 1.5 s with nothing in motion lets the loop render every other frame
      const busy = this.explore || this.intro || this.blend || !holding || this.P !== this.Pt || this.dragging || this.winding || this.judder > 0 || this.sweep ||
        Math.abs(this.hackK - this.hack) > .005 || this.brakeK !== this.hack || this.sweeps.length || (this.hov && this.swT < .8) || this.offY || this.offP || Math.abs(this.lamp - this.lampT) > .005 ||
        Math.abs(this.vx - vxT) > .001 || Math.abs(this.vy - vyT) > .001
      if (busy) this.busyT = now
      this.idle = !RM && now - this.busyT >= 1.5
      this.render()
    },
    simulate(dt, now) {
      const P = MV_PT, X = this.tmp
      const moving = !RM || this.running; const go = !this.hack && moving
      if (go) this.run += dt
      this.wind = Math.max(.42, this.wind - (go ? dt * .0012 : 0))
      if (this.winding) { this.windClock = (this.windClock || 0) + dt; while (this.windClock > .09) { this.windClock -= .09; this.windTooth() } }
      const A = this.amp = 250 * Math.PI / 180 * (.72 + .28 * this.wind); const w = Math.PI * 5
      let th; if (this.hack) th = this.thFreeze || 0; else if (!moving && RM) th = A * .42; else th = A * Math.sin(w * this.run); this.th = th
      const om = this.hack ? 0 : A * w * Math.cos(w * this.run)
      const bt = this.run * 5, k = Math.floor(bt), fr = bt - k, e = smooth(0, .15, fr), step = k + e; const ts = step * .2
      this.bal.rotation.z = th
      // ghosts: lit sub-frame copies of the balance spread over 1/120 s
      const gh = this.bsVis && !this.mobile && !this.hack && moving && Math.abs(om) > A * w * .55; this.ghostM.opacity = gh ? .18 * Math.min(1, (Math.abs(om) / (A * w) - .55) / .3) : 0; this.ghost.visible = this.ghostM.opacity > .01
      if (this.ghost.visible) { const o = X.o; for (let i = 0; i < 4; i++) { const tt = this.run - (i + 1) / 480; o.position.set(P.L[0], P.L[1], 1.78); o.rotation.set(0, 0, A * Math.sin(w * tt)); o.updateMatrix(); this.ghost.setMatrixAt(i, o.matrix) } this.ghost.instanceMatrix.needsUpdate = true }
      // train at real ratios from the escapement count
      const mesh = (t1, N1, N2, c1, c2) => { const al = Math.atan2(c2[1] - c1[1], c2[0] - c1[0]); return al + Math.PI - Math.PI / N2 - (N1 / N2) * (t1 - al) }
      const tc = ts / 3600 * Math.PI * 2; const t3 = mesh(tc, 80, 10, P.C, P.T), t4 = mesh(t3, 75, 10, P.T, P.F), te = mesh(t4, 80, 8, P.F, P.E)
      const alB = Math.atan2(P.C[1] - P.B[1], P.C[0] - P.B[0]); const tb = alB + (alB + Math.PI - Math.PI / 12 - tc) / 7.5
      this.wC.rotation.z = tc; this.w3.rotation.z = t3; this.w4.rotation.z = t4; this.wE.rotation.z = te; this.barrel.rotation.z = tb
      const side = k % 2 ? 1 : -1; this.palA = lerp(-side, side, e) * 10 * Math.PI / 180; this.pal.rotation.z = this.palA
      // ratchet + click + crown
      const ra = -this.teeth * Math.PI * 2 / 60; this.ratchet.rotation.z = ra; this.crownW.rotation.z = -ra * 60 / 24 + .1
      this.clickT = Math.min(1, this.clickT + dt / .09); this.click.rotation.z = -.2 + .16 * Math.sin(Math.PI * Math.min(1, this.clickT))
      if (this.judder > 0) { this.judder = Math.max(0, this.judder - dt) }
      this.hackK = RM && !this.running ? this.hack : lerp(this.hackK, this.hack, 1 - Math.exp(-dt * 12))
      const jx = this.judder > 0 ? Math.sin(now * 90) * .09 * (this.judder / .5) : 0
      this.crown.position.x = this.hackK * 1.25 + jx; this.crown.rotation.x = (this.crownSpin || 0); this.crownP.position.x = this.hackK * 1.25
      this.lev.rotation.z = this.levA + .55 - .55 * this.hackK
      // hairspring: coil offset by the balance angle, collet to stud
      if (this.bsVis) {
        const pa = this.hsG.attributes.position.array, N = this.hsN, r0 = .56, r1 = 3.4, hw = .022, hh = .1
        const st = this.studA; for (let i = 0; i < N; i++) {
          const s = i / (N - 1); const a = st - Math.PI * 2 * 13 * (1 - s) + th * (1 - s); const r = r0 + (r1 - r0) * s; const ca = Math.cos(a), sa = Math.sin(a), j = i * 12
          pa[j] = ca * (r - hw); pa[j + 1] = sa * (r - hw); pa[j + 2] = hh; pa[j + 3] = ca * (r + hw); pa[j + 4] = sa * (r + hw); pa[j + 5] = hh; pa[j + 6] = ca * (r + hw); pa[j + 7] = sa * (r + hw); pa[j + 8] = 0; pa[j + 9] = ca * (r - hw); pa[j + 10] = sa * (r - hw); pa[j + 11] = 0
        }
        this.hsG.attributes.position.needsUpdate = true
      }
      // moving jewels: pallet stones (long axis toward the escape wheel) and the impulse jewel
      {
        const J = this.jewP, m = X.m, q = X.q, v = X.v, sv = X.s, cs = Math.cos(this.palA), sn = Math.sin(this.palA)
        this.palStones.forEach((s, i) => { const x = P.P[0] + s[0] * cs - s[1] * sn, y = P.P[1] + s[0] * sn + s[1] * cs; q.setFromAxisAngle(X.z, Math.atan2(P.E[1] - y, P.E[0] - x)); v.set(x, y, 1.09); sv.set(.5, .2, .26); m.compose(v, q, sv); J.setMatrixAt(i, m) })
        const ia = th + Math.atan2(P.P[1] - P.L[1], P.P[0] - P.L[0]); q.setFromAxisAngle(X.z, ia); v.set(P.L[0] + Math.cos(ia) * .72, P.L[1] + Math.sin(ia) * .72, 1.12); sv.set(.16, .2, .32); m.compose(v, q, sv); J.setMatrixAt(2, m); J.instanceMatrix.needsUpdate = true
      }
      // hands: dead-beat seconds on Orange County time
      let D; const real = this.realD(); const rq = Math.floor(real * 5) / 5 + smooth(0, .15, (real * 5) % 1) * .2
      if (this.hack) D = this.Dset; else if (this.sweep) { const u = (now - this.sweep.t0) / 1.2; let d = rq - this.sweep.from; d = ((d % 43200) + 43200 + 21600) % 43200 - 21600; if (u >= 1) { this.sweep = null; D = rq } else { const e2 = u < .5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; D = this.sweep.from + d * (RM ? 1 : e2) } }
      else D = rq
      this.dispD = D; const Dm = ((D % 43200) + 43200) % 43200
      this.hH.rotation.z = Dm / 43200 * Math.PI * 2; this.hM.rotation.z = (Dm % 3600) / 3600 * Math.PI * 2; this.hS.rotation.z = (Dm % 60) / 60 * Math.PI * 2
      this.sea.rotation.z = -(Dm % 3600) / 3600 * Math.PI * 2
      const sec = Dm % 60; if (this.lastSec !== undefined && sec < this.lastSec - 30 && this.flip > .5 && !this.hack) { this.flashT = now } this.lastSec = sec
      this.flashM.opacity = this.flashT ? Math.max(0, 1 - (now - this.flashT) / 1.4) * .95 : 0; this.flashP.visible = this.flashM.opacity > .01
      this.Dm = Dm
      // power reserve: the hand climbs with the real wind and eases back as it runs down (set directly when nothing may move)
      const rt = RES_BASE - lerp(-RES_A, RES_A, clamp((this.wind - .3) / .7, 0, 1))
      this.resR = this.resR == null || (RM && !this.running) ? rt : lerp(this.resR, rt, 1 - Math.exp(-dt * 6)); this.resH.rotation.z = this.resR
      // the day-date turns at Orange County midnight: the string is checked once a minute
      if (!this.dateChk || now - this.dateChk > 60) { this.dateChk = now; this.drawDate(false) }
    },
    render() {
      const r = this.r, cam = this.cam
      r.shadowMap.needsUpdate = true; cam.layers.set(0); r.setRenderTarget(this.rt); r.clear(); r.render(this.sc, cam); this.calls = r.info.render.calls
      if (this.bsVis) { this.cpQ.material.uniforms.t.value = this.rt.texture; r.setRenderTarget(this.rtH); this.cpQ.render(r); this.jewM.uniforms.uBg.value = this.rtH.texture; cam.layers.set(1); r.setRenderTarget(this.rt); const ac0 = r.autoClear; r.autoClear = false; r.render(this.sc, cam); r.autoClear = ac0; cam.layers.set(0) }
      r.setRenderTarget(this.rtD1); this.gq.render(r); r.setRenderTarget(this.rtD2); this.fq.render(r)
      r.setRenderTarget(null); this.comp.render()
      // the canvas fades in over the poster once it holds a real frame
      if (!this.shown) { this.shown = true; root.classList.add('mvh-shown') }
    },
    // ------------------------------------------------------------------ teardown: every GPU resource, then the context itself
    teardown() {
      const r = this.r; if (!r) return; this.r = null; this.built = false
      const seen = new Set()
      const tex = t => { if (t && t.isTexture && !seen.has(t)) { seen.add(t); t.dispose() } }
      const texIn = u => { if (u) for (const k in u) { const v = u[k] && u[k].value; if (v && v.isTexture) tex(v) } }
      const mat = m => {
        if (!m || seen.has(m)) return; seen.add(m)
        for (const k in m) { const v = m[k]; if (v && v.isTexture) tex(v) }
        texIn(m.uniforms); if (m.userData) texIn(m.userData.u); m.dispose()
      }
      const geo = g => { if (g && !seen.has(g)) { seen.add(g); g.dispose() } }
      if (this.sc) {
        this.sc.traverse(o => { geo(o.geometry); if (o.material) [].concat(o.material).forEach(mat); if (o.isInstancedMesh && o.dispose) o.dispose() })
        this.sc.environment = null
      }
      for (const m of this.mats || []) mat(m)
      for (const t of [this.engTex, this.paperT, this.dialT, this.dateT, this.blank]) tex(t)
      if (this.spot && this.spot.shadow && this.spot.shadow.map) this.spot.shadow.map.dispose()
      for (const t of [this.rt, this.rtH, this.rtD1, this.rtD2, this.envRT]) if (t) { if (t.depthTexture) t.depthTexture.dispose(); t.dispose() }
      for (const fq of [this.cpQ, this.gq, this.fq]) if (fq) { mat(fq.material); fq.dispose() }
      if (this.comp) {
        for (const p of this.comp.passes) {
          if (p.material) mat(p.material)
          if (p.fsQuad) p.fsQuad.dispose()
          if (p === this.bloom) { [p.materialHighPassFilter, p.compositeMaterial, p.materialCopy, p.basic].concat(p.separableBlurMaterials || []).forEach(mat); p.dispose() }
        }
        if (this.comp.copyPass) { mat(this.comp.copyPass.material); this.comp.copyPass.fsQuad.dispose() }
        this.comp.renderTarget1.dispose(); this.comp.renderTarget2.dispose()
      }
      // forceContextLoss() on a context the browser already lost only makes three warn that the extension is missing
      const lost = (() => { try { return r.getContext().isContextLost() } catch (_) { return true } })()
      r.setRenderTarget(null); r.renderLists.dispose(); r.dispose(); if (!lost) r.forceContextLoss()
      this.sc = this.comp = this.bloom = this.dof = this.grade = this.fxaa = this.rt = this.rtH = this.rtD1 = this.rtD2 = this.envRT = null
      this.mats = []; this.partMats = {}; this.prox = []; this.envMats = []; this.engMats = []; this.bridgeSide = []; this.dateC = null; this.dateT = null; this.sweeps = []; this.swOn = new Set()
    },
  }

  // ------------------------------------------------------------------ the Exp loop (rAF only while visible, motion allowed and built)
  mv.tick = t => {
    if (!mv.running) return
    // reading at a hold: render every other frame (dt adds up over the skipped one), and keep those intervals out of perf()
    if (mv.idle && !mv.skipF) { mv.skipF = true; mv.raf = requestAnimationFrame(mv.tick); return }
    mv.skipF = false
    const ms = t - mv.last, dt = Math.min(.05, Math.max(0, ms / 1000)); mv.last = t
    const thr = mv.idle || mv.thr; mv.thr = mv.idle
    mv.frame(dt, t / 1000); if (!RM && !mv.dead && !thr) mv.perf(ms)
    if (mv.running) mv.raf = requestAnimationFrame(mv.tick)
  }
  mv.sync = () => {
    const motion = !RM || (mv.motionOK && mv.motionOK()); const want = mv.active && mv.vis && mv.inited && motion && !mv.dead
    if (want && !mv.running) { mv.running = true; mv.last = performance.now(); mv.skipF = false; if (mv.pf) { mv.pf.a = []; mv.pf.skip = Math.max(mv.pf.skip, 20) } mv.raf = requestAnimationFrame(mv.tick) }
    else if (!want && mv.running) { mv.running = false; cancelAnimationFrame(mv.raf) }
  }
  mv.kick = () => { if (mv.running || !mv.active || !mv.inited || mv.kq || !mv.vis || mv.dead) return; mv.kq = true; mv.kraf = requestAnimationFrame(t => { mv.kq = false; mv.frame(1 / 60, t / 1000) }) }

  // IntersectionObserver can't see overlays, so the phone nav screen (which covers the hero completely) counts as hidden too
  const updateVis = () => { mv.vis = inView && !document.hidden && !document.querySelector('.VPNavScreen'); mv.sync(); if (mv.vis) mv.kick() }

  async function start() {
    if (!webglOK()) { fail('nogl'); return }
    try { await loadThree(opts.three) } catch (err) { fail('load', err); return }
    if (disposed) return
    // a context lost mid-visit (iOS drops it on backgrounding or under memory pressure) leaves the still up; preventDefault lets the
    // browser hand the context back, and the scene is rebuilt on the same canvas when it does
    on(E.cv, 'webglcontextlost', ev => { ev.preventDefault(); if (!disposed) fail(mv.inited ? 'lost' : 'load') })
    on(E.cv, 'webglcontextrestored', () => { if (!disposed && failed && mv.inited) restore() })
    try { boot() } catch (err) { fail('load', err); return }
    if (disposed) return
    io = new IntersectionObserver(ents => { for (const en of ents) inView = en.isIntersecting; updateVis() }, { threshold: 0 })
    io.observe(root)
    on(document, 'visibilitychange', updateVis)
    const nav = document.querySelector('.VPNav')
    if (nav && typeof MutationObserver !== 'undefined') { mo = new MutationObserver(updateVis); mo.observe(nav, { childList: true, subtree: true }) }
    ro = new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => { if (mv.inited && !mv.dead) { mv.resize(); mv.kick() } }, 120) })
    ro.observe(root)
  }
  function boot() {
    mv.init()
    mv.inited = true
    root.classList.add('mvh-live'); mv.cvMode()
    fire('onReady')
  }
  function restore() {
    // a rebuild after a lost context resumes the take where the reader is (the tour state lives on mv) instead of replaying the opening
    failed = false; mv.dead = false; mv.noIntro = true; mv.fly = null; mv.explore = false; mv.blend = null; mv.coOn = null
    E.fb.hidden = true; root.classList.remove('mvh-dead')
    try { boot() } catch (err) { fail('load', err); return }
    updateVis()
  }
  start()

  return {
    /** the long take: set() follows scroll, jump() flies one arc to a stop, explore() frees the camera, at() reads state or a stop's pose */
    tour: {
      set: (st, o) => { if (!disposed) mv.tourSet(st, o) },
      jump: i => { const k = stopIdx(i); if (k >= 0 && !disposed) mv.tourSet({ i: k, s: 1, q: 0 }, { jump: true }) },
      explore: on => disposed ? false : mv.setExplore(on === undefined ? !mv.explore : on),
      at: i => mv.at(i),
    },
    /** 'brake' pulls the crown (true) or pushes it in; 'wind' holds the crown winding (true) or lets go, or a number adds that many teeth */
    instrument: (name, on) => disposed ? false : mv.instrument(name, on),
    /** the stop ids of a lens (their parts catch the light in turn), or null */
    setLens: ids => { if (!disposed) mv.setLens(ids) },
    get ready() { return !!mv.inited && !mv.dead },
    get reducedMotion() { return RM },
    /** renderer and tour stats for tests */
    stats: () => mv.r ? {
      calls: mv.calls, running: mv.running, vis: mv.vis, idle: !!mv.idle, geometries: mv.r.info.memory.geometries, textures: mv.r.info.memory.textures, programs: mv.r.info.programs ? mv.r.info.programs.length : 0,
      explore: mv.explore, P: mv.P, Pt: mv.Pt, i: mv.ti, flip: mv.flip, hack: mv.hack, brakeK: mv.brakeK, wind: mv.wind, winding: mv.winding, lamp: mv.lampT,
      cam: { yaw: mv.cur.yaw, pitch: mv.cur.pitch, dist: mv.cur.dist, t: mv.cur.t.toArray() }, bal: mv.bal ? mv.bal.rotation.z : 0, reserve: mv.resH ? mv.resH.rotation.z : 0, date: mv.dateS || '',
    } : null,
    dispose() {
      if (disposed) return; disposed = true
      mv.active = false; mv.dead = true; mv.running = false
      cancelAnimationFrame(mv.raf); cancelAnimationFrame(mv.kraf)
      clearTimeout(rt); for (const id of timers) clearTimeout(id); timers.clear()
      if (io) io.disconnect(); if (ro) ro.disconnect(); if (mo) mo.disconnect(); io = ro = mo = null
      ac.abort()
      try { mv.teardown() } catch (err) { console.error('[movement] dispose', err) }
      root.classList.remove('mvh-live', 'mvh-shown', 'mvh-exploring')
    },
  }
}

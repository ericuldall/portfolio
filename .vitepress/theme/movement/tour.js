// The tour driver. Native scroll is the camera's place in the take, so this module turns the page position into the
// {i, s, q} the scene follows, keeps the address bar on the stop being read, and handles every in-page hash: the lens
// doors and route lists, the rail, the HUD, the VitePress nav and the old homepage hashes (FORWARD).
//
// Bands, per stop k after #top, in document px:   breathTop ── breath ──▶ holdTop ── panel ── dwell ──▶ end
//   anchor y = scrollY + .62 · innerHeight (.70 on phones)
//   breath  s = (y - breathTop) / (holdTop - breathTop), q = 0
//   hold    s = 1, q = (y - (holdTop + panelH / 2)) / (end - holdTop - panelH / 2), clamped
// The scene reads U = i - 1 + s. #top is always {i: 0, s: 1, q: 0}, so the end of the intro and the first hold match.
//
// Client only (HomeMovement creates it in onMounted). Layout is never read in the scroll handler: the band offsets are
// cached and re-measured on ResizeObserver, document.fonts.ready, load, image loads and folds.
//
// The reader's place is kept as a position inside the bands ({k, g, f}: the stop, its segment and how far through it),
// not as a pixel offset. A re-measure (web fonts landing, a resize or a rotation, a fold) puts the page back at the same
// place in the take, and history entries carry it, so Back, Forward and reload land on the exact frame even when the
// page has a different height than when the entry was saved.
import { FORWARD, LENSES } from './data.js'

// the faces the article sets (the Google Fonts link in config.mts); start() waits for them so it measures the final layout
const FACES = ['400 17px "Inter Tight"', '500 17px "Inter Tight"', '600 17px "Inter Tight"', '400 13px "IBM Plex Mono"', '500 13px "IBM Plex Mono"',
  '500 40px "Cormorant Garamond"', '600 40px "Cormorant Garamond"', 'italic 500 40px "Cormorant Garamond"', 'italic 600 40px "Cormorant Garamond"']

// when the last popstate came (module scope, so it outlives one mount): an SPA Back to the homepage remounts it, and the
// entry's saved position is the frame to restore
let lastPop = -1e9
if (typeof window !== 'undefined') window.addEventListener('popstate', () => { lastPop = performance.now() }, true)

const ANCHOR = 0.62
const ANCHOR_PHONE = 0.70
const PARK_MAX = 0.72 // panels shorter than this share of the viewport park while the dwell pushes in
const HASH_DELAY = 600 // ms a stop stays active before the address bar follows it
const EXPLORE_SCROLL = 40 // px of page scroll that ends explore mode
const FAR_FRAME = 3 // stops crossed in one frame that turn into a far-jump flight
const FAR_LINK = 2 // stops away a link, the rail, a hash or ‹ › must target to fly instead of scrub
const LENS_KEY = 'mv-lens'
const LENS_START = 'frozen-crow' // where a lens door or a lens hash lands
const WHOLE_TOUR = 'foreword' // the nav's "The whole tour" target; arriving there by hash clears the lens
// keys go to the control that has focus inside these, never to the tour
const KEY_OWNERS = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="application"], [role="slider"], [role="tablist"], [role="menu"], [role="menubar"], [role="listbox"], [role="radiogroup"], [role="grid"], [role="tree"]'

const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v)
const isPhone = () => window.innerWidth < 600 // the scene's phone test (stage width under 600)
const LENS_IDS = Object.keys(LENSES || {}).length ? Object.keys(LENSES) : ['marketing', 'technology', 'ai']

// FORWARD as {oldId: newId}. Accepts ids with or without '#' (and '/#'), as an object or as [old, new] pairs.
const FWD = {}
for (const [k, v] of Object.entries(Array.isArray(FORWARD) ? Object.fromEntries(FORWARD) : FORWARD || {})) {
  FWD[String(k).replace(/^\/?#/, '')] = String(v).replace(/^\/?#/, '')
}

const decode = h => {
  try { return decodeURIComponent(h) } catch (_) { return h }
}

export function createTourDriver({ root, stops, reduced = false, onState, onActive, onLens, onExploreScroll } = {}) {
  const list = (stops || []).map(s => (typeof s === 'string' ? { id: s } : s))
  const ids = list.map(s => s.id)
  const n = ids.length
  const index = new Map(ids.map((id, k) => [id, k]))
  // the sticky picture and the controls layer over the article (the rail, the HUD); both count as 'the stage'
  const stages = [root.querySelector('.mvu-stage'), root.querySelector('.mvu-ui')].filter(Boolean)
  const stage = stages.length ? { contains: el => stages.some(s => s.contains(el)), querySelectorAll: q => stages.flatMap(s => Array.from(s.querySelectorAll(q))) } : null
  const els = [] // per stop: {sec, breath, panel, rail}
  const bands = [] // per stop: {breathTop, holdTop, end, panelH, snap}
  let H = window.innerHeight
  let phone = isPhone()
  let lens = null
  let active = -1
  let last = null // last {i, s, q} sent
  let lastU = null
  let started = false
  let startP = null
  let dead = false
  let rafId = 0
  let measureId = 0
  let hold = false // a hash re-snap is pending, so the scroll positions in between are not the take
  let pendingJump = false
  let pinned = -1 // stop the page was snapped to; it re-snaps after a re-measure until the reader scrolls
  let expectY = null // the scroll position our own scrollTo asked for, to tell it from the reader's
  let measuredH = 0 // the document height the cached bands were measured at
  let exploringOn = false
  let exploreY = 0
  let selfFocus = false
  let hashT = 0
  let idleT = 0
  let prevRestore = null
  let lastPos = null // the reader's place in the bands at the last compute ({k, g, f}), what a re-measure holds on to
  // After a popstate the tour has put the page where it belongs, but two scrolls can still arrive behind it: the browser's
  // own fragment scroll and VitePress's (its popstate listener reloads the route and scrolls after an async page load;
  // listeners on window run in the order they were added, so VitePress's can't be stopped). For a short while a scroll
  // that isn't ours is undone, unless the reader has touched the wheel, the screen or the keyboard since.
  let vpGuard = null // {until, target}
  let inputT = -1e9 // the reader's last wheel, touch, pointer or key press
  let measuredW = 0
  const homePath = location.pathname
  const off = [] // listener removers

  const listen = (el, type, fn, opts) => {
    el.addEventListener(type, fn, opts)
    off.push(() => el.removeEventListener(type, fn, opts))
  }
  const cssEscape = s => (window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/["\\]/g, '\\$&'))

  // ---- lenses -------------------------------------------------------------------------------------------------------

  function lensOf(k) {
    let l = list[k].lens
    if (l == null) {
      // stops passed as bare ids: fall back to the SSR data-lens attribute ('all' or space-separated lens ids)
      const a = els[k] && els[k].sec && els[k].sec.getAttribute('data-lens')
      l = !a || a === 'all' ? 'all' : a.split(/[\s,]+/).filter(Boolean)
    }
    return l === 'all' ? 'all' : Array.isArray(l) ? l : [l]
  }
  const inLens = (k, l) => {
    if (!l) return true
    const s = lensOf(k)
    return s === 'all' || s.includes(l)
  }
  const lensIds = l => (l ? ids.filter((_, k) => inLens(k, l)) : null)

  function applyLens(l) {
    lens = LENS_IDS.includes(l) ? l : null
    root.setAttribute('data-lens', lens || '')
    for (let k = 0; k < n; k++) {
      const e = els[k]
      if (!e || !e.sec) continue
      const f = !inLens(k, lens)
      e.sec.classList.toggle('is-folded', f)
      // a breath that carries a chapter title card keeps its height, so the card never runs over its neighbours
      if (e.breath) e.breath.classList.toggle('is-folded', f && !e.breath.classList.contains('mvu-breath--card'))
      for (const a of e.rail) a.classList.toggle('is-off', f)
    }
    try {
      if (lens) sessionStorage.setItem(LENS_KEY, lens)
      else sessionStorage.removeItem(LENS_KEY)
    } catch (_) {}
  }

  // Set the lens. With keep (the default once the tour runs) the reader stays at the same place in the active stop
  // while the stops around it fold or unfold.
  function setLens(l, o = {}) {
    const keep = o.keep !== false && started && bands.length && active >= 0
    const ref = keep ? { k: active, off: window.scrollY - bands[active].holdTop } : null
    applyLens(l)
    if (started) {
      measure({ resnap: false, send: false })
      if (ref && pinned === ref.k) {
        // the reader was snapped to this stop: land on its snap as the new layout has it
        scrollToY(bands[ref.k].snap)
      } else if (ref) {
        // same offset from the stop's top, with the anchor kept inside that stop's bands
        const b = bands[ref.k]
        const A = (phone ? ANCHOR_PHONE : ANCHOR) * H
        pinned = -1
        scrollToY(Math.max(0, Math.min(Math.max(b.holdTop + ref.off, b.breathTop - A), b.end - 1 - A)))
      }
      compute(true)
    }
    if (onLens) onLens(lens, lensIds(lens))
    return lens
  }

  // ---- measurement --------------------------------------------------------------------------------------------------

  function bind() {
    for (let k = 0; k < n; k++) {
      const id = ids[k]
      const el = document.getElementById(id)
      const sec = el && root.contains(el) ? el : null
      els[k] = {
        sec,
        breath: root.querySelector(`.mvu-breath[data-for="${cssEscape(id)}"]`),
        panel: sec ? sec.querySelector('.mvu-panel') : null,
        rail: stage ? Array.from(stage.querySelectorAll(`a[href="#${cssEscape(id)}"]`)) : [],
      }
    }
  }

  function measure(o = {}) {
    if (dead) return
    if (!els.length || els.some(e => e.sec && !e.sec.isConnected)) bind()
    // where the reader is, in the bands as they were (the last compute ran on the old layout at the old scroll position)
    const ref = o.ref || lastPos
    const before = bands.length ? bands.map(b => `${Math.round(b.breathTop)},${Math.round(b.holdTop)},${Math.round(b.end)},${Math.round(b.panelH)}`).join(';') : ''
    const H0 = H
    const W0 = measuredW
    const sy = window.scrollY
    H = window.innerHeight
    measuredW = window.innerWidth
    phone = isPhone()
    const nav = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--vp-nav-height')) || 0
    const A = (phone ? ANCHOR_PHONE : ANCHOR) * H
    for (let k = 0; k < n; k++) {
      const e = els[k]
      if (!e.sec) {
        // a stop the page doesn't render: give it an empty band at the previous stop's end
        const p = bands[k - 1]
        const y = p ? p.bottom : 0
        bands[k] = { breathTop: y, holdTop: y, bottom: y, panelH: 0, snap: y }
        continue
      }
      const r = e.sec.getBoundingClientRect()
      const holdTop = r.top + sy
      const breathTop = e.breath ? e.breath.getBoundingClientRect().top + sy : holdTop
      const panelH = e.panel ? e.panel.offsetHeight : 0
      // a jump lands where the native anchor jump does: the section's scroll-margin-top (nav + 10vh in movement.css)
      const sm = parseFloat(getComputedStyle(e.sec).scrollMarginTop) || nav + 0.1 * H
      bands[k] = { breathTop: Math.min(breathTop, holdTop), holdTop, bottom: r.bottom + sy, panelH, sm, snap: k === 0 ? 0 : holdTop - sm, opener: e.sec.getAttribute('data-weight') === 'opener' }
      // short panels park (sticky) while the dwell pushes the camera into the Detail shot; phones never park
      if (e.panel) e.panel.classList.toggle('is-park', !phone && panelH > 0 && panelH < PARK_MAX * H)
    }
    measuredH = document.documentElement.scrollHeight
    const maxY = Math.max(0, measuredH - H)
    for (let k = 0; k < n; k++) {
      const b = bands[k]
      b.end = k < n - 1 ? Math.max(bands[k + 1].breathTop, b.holdTop) : b.bottom
      // A short stop (a caption, a folded stop, Results) is shorter than the reading line's drop below the landing, so the
      // standard landing would put the line well into its push, or past its end into the next breath. Such a stop lands
      // with its panel's middle on the reading line instead: its own hold frame, the Part shot. A chapter opener keeps
      // the standard landing (its caption across the top, the subject below) unless the line would leave the stop.
      if (k > 0 && b.sm !== undefined) {
        const mid = b.holdTop + 0.5 * b.panelH
        if (b.snap + A > mid + (b.opener ? 0.97 : 0.6) * Math.max(0, b.end - mid)) b.snap = Math.min(b.snap, Math.floor(mid - A) - 1)
        b.snap = Math.max(b.snap, Math.ceil(b.holdTop - A) + 1)
      }
      b.snap = Math.min(Math.max(0, Math.round(b.snap)), maxY)
    }
    const after = bands.map(b => `${Math.round(b.breathTop)},${Math.round(b.holdTop)},${Math.round(b.end)},${Math.round(b.panelH)}`).join(';')
    const changed = after !== before || H !== H0 || measuredW !== W0
    // The layout moved under the reader (fonts, images, a fold, a resize or a rotation): a stop the page was snapped to
    // keeps its exact landing, and anywhere else the reader stays at the same place in the take.
    if (o.resnap !== false && !hold && (changed || o.ref)) {
      let target = null
      if (pinned >= 0) target = bands[pinned].snap
      else if (ref && started) target = scrollFor(ref)
      if (target !== null && Math.abs(window.scrollY - target) >= 1) {
        scrollToY(target)
        // our own re-snap never counts as the reader scrolling out of explore mode
        if (exploringOn) exploreY = expectY
      }
    }
    if (o.send !== false) compute(true)
  }

  // The reader's place as {k, g, f}: stop k, segment g (0 the breath, 1 the hold up to the panel's middle, 2 the push to
  // the band's end) and f, how far through it. y is the reading line (document px). The arrival keeps the page offset.
  function posAt(y) {
    if (!bands.length) return null
    let k = 0
    for (let j = 1; j < n; j++) {
      if (y >= bands[j].breathTop) k = j
      else break
    }
    const b = bands[k]
    const A = (phone ? ANCHOR_PHONE : ANCHOR) * H
    if (k === 0) {
      const e = (n > 1 ? bands[1].breathTop : b.bottom) - A
      return { k: 0, g: 0, f: e > 0 ? clamp01((y - A) / e) : 0 }
    }
    if (y < b.holdTop) {
      const span = b.holdTop - b.breathTop
      return { k, g: 0, f: span > 0 ? clamp01((y - b.breathTop) / span) : 1 }
    }
    const a = b.holdTop + 0.5 * b.panelH
    if (y < a) return { k, g: 1, f: clamp01((y - b.holdTop) / (a - b.holdTop)) }
    return { k, g: 2, f: b.end - a > 0 ? clamp01((y - a) / (b.end - a)) : 0 }
  }
  // the page offset that puts the reading line at that place in the bands as they are now
  function scrollFor(p) {
    const k = p && Number.isInteger(p.k) ? p.k : -1
    const b = bands[k]
    if (!b) return null
    const A = (phone ? ANCHOR_PHONE : ANCHOR) * H
    const f = clamp01(+p.f || 0)
    let y
    if (k === 0) y = A + f * Math.max(0, (n > 1 ? bands[1].breathTop : b.bottom) - A)
    else if (p.g === 0) y = b.breathTop + f * (b.holdTop - b.breathTop)
    else {
      const a = b.holdTop + 0.5 * b.panelH
      y = p.g === 1 ? b.holdTop + f * (a - b.holdTop) : a + f * (b.end - a)
    }
    const maxY = Math.max(0, document.documentElement.scrollHeight - H)
    return Math.min(Math.max(0, Math.round(y - A)), maxY)
  }
  const validPos = p => (p && Number.isInteger(p.k) && p.k >= 0 && p.k < n && [0, 1, 2].includes(p.g) && Number.isFinite(+p.f) ? { k: p.k, g: p.g, f: +p.f } : null)

  function schedMeasure() {
    if (dead || !started || measureId) return
    measureId = requestAnimationFrame(() => {
      measureId = 0
      measure()
    })
  }

  // ---- state --------------------------------------------------------------------------------------------------------

  function stateAt(y) {
    let k = 0
    for (let j = 1; j < n; j++) {
      if (y >= bands[j].breathTop) k = j
      else break
    }
    const b = bands[k]
    if (k === 0) return { i: 0, s: 1, q: 0 }
    if (y < b.holdTop) {
      const span = b.holdTop - b.breathTop
      return { i: k, s: span > 0 ? clamp01((y - b.breathTop) / span) : 1, q: 0 }
    }
    const a = b.holdTop + 0.5 * b.panelH
    const span = b.end - a
    return { i: k, s: 1, q: span > 1 ? clamp01((y - a) / span) : y >= a ? 1 : 0 }
  }
  const anchorY = () => window.scrollY + (phone ? ANCHOR_PHONE : ANCHOR) * H
  const activeOf = st => Math.min(n - 1, Math.max(0, Math.round(st.i - 1 + st.s)))

  function compute(force) {
    rafId = 0
    if (dead || !started || hold || !bands.length) return
    const y = anchorY()
    lastPos = posAt(y)
    const st = stateAt(y)
    const U = st.i - 1 + st.s
    let jump = pendingJump
    pendingJump = false
    if (lastU !== null && Math.abs(U - lastU) >= FAR_FRAME) jump = true
    if (force || !last || st.i !== last.i || st.s !== last.s || st.q !== last.q) {
      const first = !last
      last = st
      lastU = U
      if (onState) onState({ i: st.i, s: st.s, q: st.q }, { jump: jump && !first })
    }
    const a = activeOf(st)
    if (a !== active) {
      active = a
      if (onActive) onActive(a, ids[a])
      clearTimeout(hashT)
      hashT = setTimeout(syncHash, HASH_DELAY)
    }
    if (exploringOn && Math.abs(window.scrollY - exploreY) >= EXPLORE_SCROLL) {
      exploringOn = false
      root.classList.remove('is-exploring')
      if (onExploreScroll) onExploreScroll()
    }
  }

  function onScroll() {
    if (dead) return
    if (!rafId) rafId = requestAnimationFrame(() => {
      const moved = expectY === null || Math.abs(window.scrollY - expectY) >= 1
      // A page that grew or shrank (web fonts reflowing the text, an image, a resize) can move the scroll position through
      // scroll anchoring or clamping before the re-measure runs. That isn't the reader: re-measure, which puts the reader
      // back where they were in the take (or on the stop they were snapped to).
      if (moved && document.documentElement.scrollHeight !== measuredH) {
        expectY = null
        rafId = 0
        measure()
        return
      }
      if (moved && vpGuard) {
        const g = vpGuard
        if (performance.now() > g.until || inputT > g.t0) vpGuard = null
        else {
          // (the place, not the pixel: content that grew above it since, an instrument appearing, moves the pixel)
          const t = g.pos ? scrollFor(g.pos) : pinned >= 0 && bands[pinned] ? bands[pinned].snap : g.target
          if (t !== null && Math.abs(window.scrollY - t) >= 1) {
            expectY = null
            rafId = 0
            scrollToY(t)
            compute(false)
            return
          }
        }
      }
      // the reader moved the page (not our own scrollTo): stop holding the last snapped stop
      if (moved) pinned = -1
      expectY = null
      compute(false)
    })
    clearTimeout(idleT)
    idleT = setTimeout(syncHash, HASH_DELAY)
  }

  // ---- history ------------------------------------------------------------------------------------------------------

  const urlFor = k => location.pathname + location.search + (k > 0 ? '#' + ids[k] : '')
  // scrollPosition is VitePress's own field (it restores it on an SPA Back); mvPos is the place in the take, which
  // survives a page that has a different height by the time the entry comes back, and mvLens the lens it was read in
  const withPos = (y, extra) => {
    const p = bands.length ? posAt(y + (phone ? ANCHOR_PHONE : ANCHOR) * H) : null
    return Object.assign({}, history.state, extra, { scrollPosition: Math.round(y), mvPos: p, mvLens: lens })
  }

  // The address bar follows the stop being read (replaceState, so the back stack never fills). The entry also keeps
  // the exact scroll position, which VitePress restores on Back and Forward.
  function syncHash() {
    // (an SPA visit away has already pushed the next page's URL before this page unmounts: never touch that entry)
    if (dead || !started || hold || active < 0 || location.pathname !== homePath) return
    const url = urlFor(active)
    const y = Math.round(window.scrollY)
    const st = history.state
    if (location.pathname + location.search + location.hash === url && st && st.scrollPosition === y && st.mvLens === lens) return
    try { history.replaceState(withPos(y), '', url) } catch (_) {}
  }

  // Go back to a saved entry: its lens, then its place in the take (or its bare scroll position)
  function restoreEntry(st) {
    const p = validPos(st && st.mvPos)
    if (st && st.mvLens !== undefined && (LENS_IDS.includes(st.mvLens) ? st.mvLens : null) !== lens) {
      applyLens(st.mvLens)
      measure({ resnap: false, send: false })
      if (onLens) onLens(lens, lensIds(lens))
    }
    const y = p ? scrollFor(p) : st && typeof st.scrollPosition === 'number' ? st.scrollPosition : null
    if (y === null) return false
    pinned = -1
    scrollToY(y)
    lastPos = p || posAt(anchorY())
    return true
  }

  function scrollToY(y) {
    // (the browser clamps a target past the end of a page that is still growing; expect where it will really land)
    expectY = Math.round(Math.min(y, Math.max(0, document.documentElement.scrollHeight - window.innerHeight)))
    try { window.scrollTo({ top: y, left: 0, behavior: 'instant' }) } catch (_) { window.scrollTo(0, y) }
  }

  function focusEl(el) {
    if (!el) return
    if (!el.matches('a[href], button, input, select, textarea, [tabindex]')) el.setAttribute('tabindex', '-1')
    selfFocus = true
    try { el.focus({ preventScroll: true }) } catch (_) {}
    selfFocus = false
  }

  // ---- moving -------------------------------------------------------------------------------------------------------

  // A hash (without '#') to {id, lens?}: lens entries, stop ids, FORWARD, then any element inside a stop.
  function resolve(h) {
    h = decode(h || '')
    if (!h) return null
    const m = /^for-(.+)$/.exec(h)
    if (m && LENS_IDS.includes(m[1])) return { id: index.has(LENS_START) ? LENS_START : ids[Math.min(2, n - 1)], lens: m[1] }
    if (index.has(h)) return { id: h }
    const f = FWD[h]
    if (f) return index.has(f) ? { id: f } : null
    const el = document.getElementById(h)
    const host = el && root.contains(el) && el.closest('.mvu-stop, #top')
    return host && index.has(host.id) ? { id: host.id } : null
  }

  // Jump to a stop (id, index or any hash resolve() knows) at its reading position: section top minus the scroll
  // margin, instantly. push adds a history entry (the default); focus moves to the stop heading (the default).
  function go(target, o = {}) {
    if (dead) return false
    const r = typeof target === 'number' ? (ids[target] ? { id: ids[target] } : null) : resolve(String(target).replace(/^\/?#/, ''))
    if (!r) return false
    if (r.lens !== undefined) applyLens(r.lens)
    if (!started) {
      // before start() the target simply becomes the start stop
      if (r.lens !== undefined && onLens) onLens(lens, lensIds(lens))
      try { history.replaceState(history.state, '', urlFor(index.get(r.id))) } catch (_) {}
      return true
    }
    if (r.lens !== undefined) measure({ resnap: false, send: false })
    const k = index.get(r.id)
    const top = bands[k].snap
    const url = urlFor(k)
    const push = o.push !== false && location.pathname + location.search + location.hash !== url
    try {
      // remember where the current entry was left, so Back returns to that exact frame
      if (push) history.replaceState(withPos(window.scrollY), '')
    } catch (_) {}
    if (active >= 0 && Math.abs(k - active) >= FAR_LINK) pendingJump = true
    scrollToY(top)
    pinned = k
    try {
      if (push) history.pushState(withPos(top, {}), '', url)
      else history.replaceState(withPos(top), '', url)
    } catch (_) {}
    compute(true)
    if (o.focus !== false) {
      const e = els[k]
      focusEl(e.sec && e.sec.querySelector('h1, h2, h3'))
    }
    if (r.lens !== undefined && onLens) onLens(lens, lensIds(lens))
    return true
  }

  // ‹ › and the keys: the previous or next stop within the active lens. Focus moves to the heading unless the step
  // came from a control in the stage (the HUD keeps focus on the button that was pressed).
  function step(d, o = {}) {
    if (dead || !started) return active
    const dir = d > 0 ? 1 : -1
    let k = -1
    for (let j = active + dir; j >= 0 && j < n; j += dir) {
      if (inLens(j, lens)) { k = j; break }
    }
    if (k < 0) return active
    const ae = document.activeElement
    const fromStage = !!(stage && ae && ae !== document.body && stage.contains(ae))
    go(k, { push: true, focus: o.focus !== undefined ? o.focus : !fromStage })
    return k
  }

  function exploring(on) {
    exploringOn = !!on
    exploreY = window.scrollY
    root.classList.toggle('is-exploring', exploringOn)
  }

  // ---- input --------------------------------------------------------------------------------------------------------

  // In-page links inside main (vp-raw, so VitePress leaves them to us): the track, the route lists, the lens doors,
  // the rail and the HUD.
  function onClick(e) {
    if (dead || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    const a = e.target && e.target.closest ? e.target.closest('a[href]') : null
    if (!a || !root.contains(a) || (a.target && a.target !== '_self') || a.hasAttribute('download')) return
    let u
    try { u = new URL(a.href, location.href) } catch (_) { return }
    if (u.origin !== location.origin || u.pathname !== location.pathname || u.search !== location.search || !u.hash) return
    const h = decode(u.hash.slice(1))
    const el = h && document.getElementById(h)
    if (el && stage && stage.contains(el)) {
      // the skip link: the chapter list lives in the sticky stage, so move focus there without scrolling the take
      e.preventDefault()
      focusEl(el)
      return
    }
    const r = resolve(h)
    // before start() the native anchor jump runs, and start() resolves the new hash
    if (!r || !started) return
    e.preventDefault()
    let l = r.lens
    if (l === undefined) {
      // a stop link inside a route list (ol#for-ai) sets that list's lens; "Or take the whole tour" clears it
      const route = a.closest('[id^="for-"]')
      const m = route && /^for-(.+)$/.exec(route.id)
      if (m && LENS_IDS.includes(m[1])) l = m[1]
      else if (r.id === WHOLE_TOUR && a.closest('#top')) l = null
    }
    if (l !== undefined && l !== lens) {
      applyLens(l)
      measure({ resnap: false, send: false })
      if (onLens) onLens(lens, lensIds(lens))
    }
    go(r.id, { push: true, focus: true })
  }

  // The VitePress nav (outside vp-raw) pushes the hash, fires hashchange and then scrolls to the element in a frame of
  // its own. Wait for that frame, then re-snap to the stop's exact position and fly there.
  function onHashChange() {
    if (dead || !started) return
    const st = history.state
    // Back or Forward to an entry we saved: VitePress puts the page back at its scrollPosition, the scroll follows
    if (st && typeof st.scrollPosition === 'number') return
    let h = decode(location.hash.slice(1))
    let r = resolve(h)
    if (!r) return
    hold = true
    queueMicrotask(() => requestAnimationFrame(() => requestAnimationFrame(() => {
      hold = false
      if (dead || location.pathname !== homePath) return
      // The address can move on again before this frame: a link to a bare '/' on this page makes VitePress push the URL it
      // is already on (Chrome keeps its fragment) and fire hashchange, then push '/' and scroll to the top. Go where the
      // address ends up, not where the event found it.
      const now = decode(location.hash.slice(1))
      if (now !== h) {
        if (!now) { go(0, { push: false, focus: true }); return }
        const r2 = resolve(now)
        if (!r2) return
        h = now
        r = r2
      }
      const l = r.lens !== undefined ? r.lens : h === WHOLE_TOUR ? null : undefined
      if (l !== undefined && l !== lens) {
        applyLens(l)
        measure({ resnap: false, send: false })
        if (onLens) onLens(lens, lensIds(lens))
      }
      go(r.id, { push: false, focus: true })
    })))
  }

  // Back, Forward, a typed fragment or location.hash on this page: the tour restores the entry's exact frame (its place in
  // the take, and its lens) or jumps to the new hash. The browser's fragment scroll and VitePress's own popstate scroll
  // (after an async page load) still arrive a few frames later; vpGuard undoes them (see onScroll). Any other path (Back
  // to another page) is VitePress's alone.
  function onPopState(e) {
    if (dead || !started || location.pathname !== homePath) return
    clearTimeout(hashT)
    const st = e.state
    const h = decode(location.hash.slice(1))
    const t0 = performance.now()
    if (st && (validPos(st.mvPos) || typeof st.scrollPosition === 'number')) {
      restoreEntry(st)
      compute(true)
    } else {
      const r = resolve(h)
      if (!r) {
        if (!h) { pinned = -1; scrollToY(0); compute(true) }
        return
      }
      const l = r.lens !== undefined ? r.lens : h === WHOLE_TOUR ? null : undefined
      if (l !== undefined && l !== lens) {
        applyLens(l)
        measure({ resnap: false, send: false })
        if (onLens) onLens(lens, lensIds(lens))
      }
      go(r.id, { push: false, focus: true })
      // the browser's own fragment focusing (which falls back to the page when the target can't take focus) runs after
      // this event; the heading takes focus back once it has
      const k = index.get(r.id)
      requestAnimationFrame(() => {
        const ae = document.activeElement
        if (!dead && (!ae || ae === document.body) && els[k] && els[k].sec) focusEl(els[k].sec.querySelector('h1, h2, h3'))
      })
    }
    vpGuard = { t0, until: t0 + 900, target: expectY !== null ? expectY : Math.round(window.scrollY), pos: pinned >= 0 ? null : lastPos }
  }
  const onInput = () => { inputT = performance.now() }

  function onKey(e) {
    if (dead || !started || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
    const key = e.key
    const d = key === 'ArrowRight' || key === 'j' || key === 'J' ? 1 : key === 'ArrowLeft' || key === 'k' || key === 'K' ? -1 : 0
    if (!d) return
    const t = e.target
    if (t && t.closest && (t.isContentEditable || t.closest(KEY_OWNERS))) return
    if (exploringOn && stage && t && stage.contains(t) && t.tagName === 'CANVAS') return
    e.preventDefault()
    // one step per press: a held key would fly through the stops at the key-repeat rate and fill the back stack
    if (e.repeat) return
    step(d)
  }

  // Keyboard focus moving into another stop's panel brings the camera along: snap to that stop, then make sure the
  // focused control is on screen (a tall panel can put a late link below the fold).
  function onFocusIn(e) {
    if (dead || !started || selfFocus) return
    const t = e.target
    if (!t || !t.closest || (stage && stage.contains(t))) return
    let kb = true
    try { kb = t.matches(':focus-visible') } catch (_) {}
    if (!kb) return
    const host = t.closest('.mvu-stop, #top')
    const k = host ? index.get(host.id) : undefined
    if (k === undefined) return
    if (k !== active) go(k, { push: false, focus: false })
    // on screen means clear of the nav and the controls over the article: the page's scroll padding (movement.css) marks
    // their bands, and scrollIntoView keeps to it
    const r = t.getBoundingClientRect()
    const cs = getComputedStyle(document.documentElement)
    const pt = parseFloat(cs.scrollPaddingTop) || 0
    const pb = parseFloat(cs.scrollPaddingBottom) || 0
    if (r.bottom > window.innerHeight - pb || r.top < pt) {
      try { t.scrollIntoView({ block: 'nearest', behavior: 'instant' }) } catch (_) { t.scrollIntoView(false) }
    }
  }

  // ---- start --------------------------------------------------------------------------------------------------------

  const frame = () => new Promise(r => requestAnimationFrame(() => r()))
  // document.fonts.ready alone settles early when nothing has started loading yet, so ask for each face the article sets
  // (that starts any that haven't), then wait for ready; never longer than 2.5 s
  const fontsReady = () => {
    const fs = document.fonts
    if (!fs) return Promise.resolve()
    const all = typeof fs.load === 'function' ? Promise.all(FACES.map(f => fs.load(f).catch(() => {}))) : Promise.resolve()
    const ready = all.then(() => (fs.ready ? fs.ready.catch(() => {}) : null))
    return Promise.race([ready, new Promise(r => setTimeout(r, 2500))])
  }
  const navType = () => {
    try { return (performance.getEntriesByType('navigation')[0] || {}).type || 'navigate' } catch (_) { return 'navigate' }
  }

  // Resolves the stop the scene should start at: its index when the page loads on a hash (or a reload puts the page
  // back mid-tour), or null for a visit that starts at the top and plays the intro.
  function start() {
    if (startP) return startP
    startP = (async () => {
      bind()
      let l = null
      try { l = sessionStorage.getItem(LENS_KEY) } catch (_) {}
      const r0 = resolve(location.hash.slice(1))
      applyLens(r0 && r0.lens !== undefined ? r0.lens : l)
      await fontsReady()
      await frame()
      await frame()
      if (dead) return null
      started = true
      // the theme leaves same-page loads to the tour while this is set (theme/index.ts)
      root.setAttribute('data-tour', '')
      // Back, Forward and reload put the page at the frame the entry saved (scrollPosition, which VitePress also
      // reads on popstate), so the browser's own restore and fragment scroll would only add a wrong frame first
      try { prevRestore = history.scrollRestoration; history.scrollRestoration = 'manual' } catch (_) {}
      // (twice: the first pass marks the short panels that park, which lengthens their dwell, so the second measures the
      // layout the reader will actually scroll)
      measure({ resnap: false, send: false })
      measure({ resnap: false, send: false })
      const r = resolve(location.hash.slice(1))
      const st0 = history.state
      const saved = st0 && typeof st0.scrollPosition === 'number' ? st0.scrollPosition : null
      const savedPos = validPos(st0 && st0.mvPos)
      // a reload, a Back or Forward into this document, or an SPA Back that remounted the homepage
      const returning = navType() === 'reload' || navType() === 'back_forward' || performance.now() - lastPop < 3000
      let k = null
      // (a reload at the very top with no hash plays the intro again, like a first visit)
      if ((saved !== null || savedPos) && (saved > 2 || (savedPos && savedPos.k > 0) || r) && returning) {
        restoreEntry(st0)
        // where the entry belongs in the layout as it is now (a re-measure can move it while this waits)
        const want = () => (savedPos ? scrollFor(savedPos) : expectY !== null ? expectY : Math.round(window.scrollY))
        let y = want()
        // An SPA Back can land here while the browser is still restoring the entry's scroll for a page that was shorter a
        // moment ago, which leaves the page at the top. Ask again for a few frames until the position holds.
        for (let t = 0; t < 30 && Math.abs(window.scrollY - y) > 2; t++) {
          await frame()
          if (dead) return null
          y = want()
          if (Math.abs(window.scrollY - y) > 2) scrollToY(y)
        }
        k = activeOf(stateAt(y + (phone ? ANCHOR_PHONE : ANCHOR) * H))
        try { history.replaceState(withPos(y), '', urlFor(k)) } catch (_) {}
        // and undo a late restore of the browser's own that arrives after this (no reader input since)
        vpGuard = { t0: performance.now(), until: performance.now() + 1500, target: y, pos: savedPos || lastPos }
      } else if (r) {
        k = index.get(r.id)
        scrollToY(bands[k].snap)
        pinned = k
        try { history.replaceState(withPos(bands[k].snap), '', urlFor(k)) } catch (_) {}
        // a jump driven by a hash moves focus to the stop heading, as a click does
        const e = els[k]
        focusEl(e && e.sec && e.sec.querySelector('h1, h2, h3'))
      } else {
        if (window.scrollY > 2) k = activeOf(stateAt(anchorY()))
        try { history.replaceState(withPos(window.scrollY), '') } catch (_) {}
      }
      compute(true)
      if (onLens) onLens(lens, lensIds(lens))
      return k
    })()
    return startP
  }

  function destroy() {
    if (dead) return
    dead = true
    root.removeAttribute('data-tour')
    cancelAnimationFrame(rafId)
    cancelAnimationFrame(measureId)
    clearTimeout(hashT)
    clearTimeout(idleT)
    if (ro) ro.disconnect()
    off.splice(0).forEach(f => f())
    try { if (prevRestore) history.scrollRestoration = prevRestore } catch (_) {}
  }

  listen(window, 'scroll', onScroll, { passive: true })
  // leaving or reloading mid-read: the entry keeps this exact frame
  listen(window, 'pagehide', syncHash)
  listen(window, 'hashchange', onHashChange)
  listen(window, 'popstate', onPopState)
  for (const t of ['wheel', 'touchstart', 'pointerdown', 'keydown']) listen(window, t, onInput, { passive: true, capture: true })
  // a rotation or a window resize re-measures even when the article's own box keeps its size
  listen(window, 'resize', schedMeasure, { passive: true })
  listen(document, 'keydown', onKey)
  listen(root, 'click', onClick)
  listen(root, 'focusin', onFocusIn)
  listen(root, 'load', schedMeasure, true) // image loads inside the track (load doesn't bubble, so capture)
  if (document.readyState !== 'complete') listen(window, 'load', schedMeasure, { once: true })
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedMeasure, () => {})
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(schedMeasure) : null
  if (ro) ro.observe(root)

  return {
    start,
    // keep: a toggle the reader pressed (Read it, More on) grew or shrank a panel; the page stays where it is
    measure: (o = {}) => {
      if (!started) return
      if (o.keep) { pinned = -1; measure({ resnap: false }) } else measure()
    },
    go,
    step,
    setLens,
    get lens() { return lens },
    get active() { return active },
    get state() { return last ? { i: last.i, s: last.s, q: last.q } : null },
    get reduced() { return !!reduced },
    exploring,
    destroy,
  }
}

<script setup>
// The homepage: one long take through the Movement. Native scroll is the camera.
//
// main.mvu is a one-cell grid. The track (the whole article, rendered at build time from data.js) comes first in the DOM
// and sits above; the sticky stage (poster, plates, the three.js canvas, the callout, the chapter rail and the HUD) comes
// second and sits under it. tour.js turns the page position into the {i, s, q} the scene follows; scene.js draws it.
// Both load on mount, so the server build and every other page never evaluate three or touch window.
//
// Classes that tour.js or the scene set (is-folded, is-park, is-off, is-exploring, mvh-*) live on elements whose own
// class attribute is static here, so a re-render never wipes them. Page state goes on data-* attributes instead.
import { h, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { withBase } from 'vitepress'
import { CHAPTERS, LENSES, MV_NOTE, STOPS, SHOW_HELD } from '../movement/data.js'
import { webglOK } from '../movement/gl.js'
import { tourAtTop } from '../movement/nav.js'
import '../movement/movement.css'

const mainEl = ref(null)
const stageEl = ref(null)
const uiEl = ref(null)
const cvEl = ref(null)
const lookEl = ref(null)
const railEl = ref(null)

// ---------------------------------------------------------------- view model (static, from data.js)
const TOP = STOPS[0]
const LATER = STOPS.slice(1)
const BY_ID = Object.fromEntries(STOPS.map(s => [s.id, s]))
const INDEX = Object.fromEntries(STOPS.map((s, i) => [s.id, i]))
const CARD = Object.fromEntries(CHAPTERS.filter(c => !c.inStop).map(c => [c.first, c]))
const LENS_KEYS = Object.keys(LENSES)
const lensAttr = s => (s.lens === 'all' ? 'all' : s.lens.join(' '))
const foldable = s => s.lens !== 'all'
const isExt = href => /^https?:/.test(href)
const ext = href => (isExt(href) ? { target: '_blank', rel: 'noopener' } : {})
// held lines render only with SHOW_HELD; the service record and Materials apply theirs to MILES and MATERIALS instead
const heldParas = s => (SHOW_HELD && !s.record && !s.groups ? s.held.filter(Boolean) : [])
// (the credit is never behind More: on phones it is the line that says I built the thing)
const hasMore = s => !!(s.more.length || s.deeper.length || heldParas(s).length)
// a hyphenated word (in-store, 4.8-star, double-click, agent-vault) never breaks across a line at its hyphen
const NW_RE = /[\p{L}\p{N}.]+(?:-[\p{L}\p{N}]+)+/gu
const NW = props => {
  const t = String(props.t || '')
  const out = []
  let i = 0
  for (const m of t.matchAll(NW_RE)) {
    if (m.index > i) out.push(t.slice(i, m.index))
    out.push(h('span', { class: 'mvu-nw' }, m[0]))
    i = m.index + m[0].length
  }
  if (i < t.length) out.push(t.slice(i))
  return out
}
NW.props = ['t']
const panelClass = s => {
  if (s.id === 'history') return 'mvu-panel mvu-panel--paper mv-paper'
  if (s.weight === 'opener') return 'mvu-panel mvu-panel--caption mvu-panel--opener'
  if (s.weight === 'light') return 'mvu-panel mvu-panel--caption'
  if (s.statement) return 'mvu-panel mvu-panel--box mvu-panel--figure'
  return 'mvu-panel mvu-panel--box'
}
// the breath before a stop: 'long' adds 15vh through CSS, a number sets it outright
const breathAttr = s => (s.breath == null ? null : String(s.breath))
const breathStyle = s => (typeof s.breath === 'number' ? { '--b': s.breath } : null)
const short = s => s.label || s.title
// the rail: front matter, the seven chapters with their stops, back matter
const RAIL = {
  front: STOPS.filter(s => !s.chapter && INDEX[s.id] < INDEX[CHAPTERS[0].first]),
  chapters: CHAPTERS.map(c => ({ c, stops: STOPS.filter(s => s.chapter === c.n) })),
  back: STOPS.filter(s => !s.chapter && INDEX[s.id] > INDEX[CHAPTERS[0].first]),
}
const LAST = STOPS.length - 1
const tickAt = id => `${(INDEX[id] / LAST) * 100}%`
// what the scene needs about each stop
const SCENE_STOPS = STOPS.map(s => ({ id: s.id, side: s.side, callout: s.callout || '', part: s.part }))

const img = p => withBase(`/${p}`)
// srcset pairs: 1x and 2x of the desktop frame, 2x and 3x of the 390 px phone frame
const SRC = {
  wide: `${img('movement-poster.jpg')} 1600w, ${img('movement-poster-2x.jpg')} 2880w`,
  tall: `${img('movement-poster-portrait.jpg')} 780w, ${img('movement-poster-portrait-2x.jpg')} 1170w`,
  introWide: `${img('movement-intro.jpg')} 1600w, ${img('movement-intro-2x.jpg')} 2880w`,
  introTall: `${img('movement-intro-portrait.jpg')} 780w, ${img('movement-intro-portrait-2x.jpg')} 1170w`,
}
// the opening frame (a macro on the balance, where the intro starts) only paints first where the intro will run
const MQ_INTRO = '(scripting: enabled) and (prefers-reduced-motion: no-preference)'
const MQ_TALL = '(max-aspect-ratio: 3/4)'
const PHONE = '(max-width: 599px), (max-height: 500px) and (orientation: landscape)'
const STILL = 'A hand-wound watch movement on a watchmaker’s bench.'
const CV_EXPLORE = "A hand-wound watch movement on a watchmaker’s bench. Drag to turn it, scroll to zoom, F flips it, W winds, H pulls the crown and L turns the lamp off. Esc goes back to the tour."
const RETICLE_D = 'M8 1.75v2M8 12.25v2M1.75 8h2M12.25 8h2'

// ---------------------------------------------------------------- page state
const live = ref(false) // the scene is running
const dead = ref(false) // no WebGL, a failed load or a lost scene: the poster and the plates stand in
const plateMode = ref(false) // ?plates: the capture of the fallback plates (no track, no HUD)
const introOK = ref(true)
const phone = ref(false)
const active = ref(TOP.id)
const lens = ref(null)
const exploring = ref(false)
const brake = ref(false)
const winding = ref(false)
const chroma = ref('idle') // idle | loading | on
const railOpen = ref(false) // the <details> that holds the chapter list (always open on desktop once JS runs)
const opened = reactive({}) // folded stops opened with Read it
const more = reactive({}) // phone: heavy panels opened with More on <name>
const rowHL = ref(-1) // the service-record line picked on the 3D card
const plates = reactive([{ src: null, on: false }, { src: null, on: false }])

let driver = null
let ctl = null
let gone = false
let phoneMQ = null
let lastState = null
let frontPlate = 0
let plateTok = 0
let windT = []
let rowT = 0
const LOG = (...a) => console.error('[movement]', ...a)

// ---------------------------------------------------------------- helpers
const idOf = x => (typeof x === 'number' ? (STOPS[x] || {}).id : x && typeof x === 'object' ? x.id : typeof x === 'string' ? x.replace(/^#/, '') : null)
const lensOf = l => {
  if (!l) return null
  if (typeof l === 'object') l = l.id || l.key || null
  l = String(l).replace(/^#?for-/, '')
  return LENS_KEYS.includes(l) ? l : null
}
const lensIds = l => STOPS.filter(s => s.lens === 'all' || s.lens.includes(l)).map(s => s.id)
const measure = () => nextTick(() => { if (driver) driver.measure() })

// ---------------------------------------------------------------- the fallback: poster, note and per-stop plates
const tall = () => window.matchMedia(MQ_TALL).matches
const plateUrl = id => img(`plates/${id}${tall() ? '-portrait' : ''}.jpg`)
function showPlate(id) {
  if (!dead.value || !id || gone) return
  const url = plateUrl(id)
  const tok = ++plateTok
  const cur = plates[frontPlate]
  if (cur.src === url && cur.on) return
  const pre = new Image()
  pre.decoding = 'async'
  pre.onload = () => {
    if (tok !== plateTok || gone) return
    const back = 1 - frontPlate
    plates[back].src = url
    const swap = () => { if (tok !== plateTok || gone) return; plates[back].on = true; plates[frontPlate].on = false; frontPlate = back }
    ;(pre.decode ? pre.decode().catch(() => {}) : Promise.resolve()).then(() => requestAnimationFrame(swap))
  }
  // a missing plate leaves the poster
  pre.onerror = () => { if (tok === plateTok) { plates[0].on = false; plates[1].on = false } }
  pre.src = url
  // and the next stop's plate is on its way before the reader gets there
  const nx = STOPS[INDEX[id] + 1]
  if (nx) { const n = new Image(); n.decoding = 'async'; n.src = plateUrl(nx.id) }
}

function still(kind) {
  introOK.value = false
  dead.value = true
  live.value = false
  if (gone || !stageEl.value) return
  const fb = (uiEl.value || stageEl.value).querySelector('[data-mv-el="fb"]')
  if (fb) { fb.textContent = MV_NOTE[kind] || MV_NOTE.load; fb.hidden = false }
  stageEl.value.classList.add('mvh-dead')
  showPlate(active.value)
}

// ---------------------------------------------------------------- tour.js and scene.js callbacks
function onState(st, o) {
  lastState = st
  if (ctl) ctl.tour.set(st, o || {})
}
function onActive(i, id) {
  id = id || idOf(i)
  if (!id || id === active.value) return
  active.value = id
  tourAtTop.value = id === TOP.id
  // leaving the escapement releases the crown (the scene does the same and reports it through onInstrument)
  if (brake.value) { brake.value = false; if (ctl) ctl.instrument('brake', false) }
  if (id !== 'history') rowHL.value = -1
  if (dead.value) showPlate(id)
}
function onLens(l, ids) {
  const next = lensOf(l)
  const changed = next !== lens.value
  lens.value = next
  if (changed) for (const k of Object.keys(opened)) delete opened[k]
  if (ctl) ctl.setLens(next ? (Array.isArray(ids) && ids.length ? ids : lensIds(next)) : null)
}
// a part picked from explore mode: the article is still hidden until this re-render, so its heading takes focus after it
let picked = false
function onPick(stop, extra) {
  const id = idOf(stop)
  if (!id || !driver) return
  picked = true
  driver.go(id, { push: true, focus: true })
  nextTick(() => {
    picked = false
    const hd = document.getElementById(`${id}-h`)
    if (hd && document.activeElement !== hd) try { hd.focus({ preventScroll: true }) } catch (_) {}
  })
  if (id === 'history' && extra && extra.row != null) pickRow(+extra.row)
}
function onStep(d) { if (driver) driver.step(d) }
function onExplore(on) {
  on = !!on
  if (on === exploring.value) return
  exploring.value = on
  if (driver) driver.exploring(on)
  const cv = cvEl.value
  if (!cv) return
  if (on) {
    cv.setAttribute('role', 'application'); cv.setAttribute('tabindex', '0'); cv.setAttribute('aria-label', CV_EXPLORE); cv.removeAttribute('aria-hidden')
    nextTick(() => { try { cv.focus({ preventScroll: true }) } catch (_) {} })
  } else {
    const had = document.activeElement === cv
    cv.removeAttribute('role'); cv.removeAttribute('aria-label'); cv.setAttribute('tabindex', '-1'); cv.setAttribute('aria-hidden', 'true')
    // Esc and Back to the tour hand focus back to Look around
    if (had || document.activeElement === document.body) nextTick(() => {
      if (picked) return
      const ae = document.activeElement
      if (ae && ae !== document.body && ae !== cv) return
      try { lookEl.value && lookEl.value.focus({ preventScroll: true }) } catch (_) {}
    })
  }
}
function onInstrument(name, on) {
  if (name === 'brake') brake.value = !!on
  else if (name === 'wind') winding.value = !!on
}
function onExploreScroll() { if (ctl) ctl.tour.explore(false); onExplore(false) }
// The callout rides the controls layer over the article, so nothing there hides it: the scene asks whether its box (stage
// px) is under a panel or a title card, and never puts the reticle or its label on one. (Read per frame only while a
// callout shows; the boxes are the page's own, padded by what their grounds and scrims spill past them.)
let coverEls = []
function covered(x, y, w, h) {
  const ui = uiEl.value
  const m = mainEl.value
  if (!ui || !m) return false
  if (!coverEls.length || !coverEls[0].isConnected) coverEls = Array.from(m.querySelectorAll('.mvu-track .mvu-panel, .mvu-track .mvu-chapter'))
  const o = ui.getBoundingClientRect()
  const l = o.left + x
  const t = o.top + y
  const r = l + w
  const b = t + h
  for (const el of coverEls) {
    const q = el.getBoundingClientRect()
    if (!q.height || q.bottom <= o.top || q.top >= o.bottom) continue
    const p = el.classList.contains('mvu-chapter') ? 24 : 8
    if (q.left - p < r && q.right + p > l && q.top - p < b && q.bottom + p > t) return true
  }
  return false
}
function onCvDown(e) { if (!exploring.value) e.preventDefault() }

// ---------------------------------------------------------------- controls
function step(d) { if (driver) driver.step(d) }
function toggleExplore() {
  if (!ctl) return
  const on = !exploring.value
  ctl.tour.explore(on)
  onExplore(on)
}
function showEverything() { if (driver) driver.setLens(null) }

// a toggle the reader pressed grows or shrinks its panel; the page stays where it is (keep)
const measureKeep = () => nextTick(() => { if (driver) driver.measure({ keep: true }) })
function toggleOpen(id) {
  if (opened[id]) delete opened[id]
  else opened[id] = true
  measureKeep()
}
function toggleMore(id) {
  if (more[id]) delete more[id]
  else more[id] = true
  measureKeep()
}

function pickRow(n) {
  rowHL.value = n
  clearTimeout(rowT)
  rowT = setTimeout(() => {
    const li = document.getElementById(`history-row-${n}`)
    if (!li) return
    const r = li.getBoundingClientRect()
    if (r.top < 0 || r.bottom > window.innerHeight) try { li.scrollIntoView({ block: 'nearest', behavior: 'instant' }) } catch (_) { li.scrollIntoView(false) }
  }, 60)
}

// the crown pulled from the escapement's panel
function toggleBrake() {
  if (!ctl) return
  const on = !brake.value
  brake.value = on
  ctl.instrument('brake', on)
}

// Hold to wind: pointer capture keeps the hold even if the pointer drifts off the button; Enter or Space adds four teeth
function windDown(e) {
  if (!ctl || (e.pointerType === 'mouse' && e.button !== 0)) return
  e.preventDefault()
  try { e.currentTarget.setPointerCapture(e.pointerId) } catch (_) {}
  winding.value = true
  ctl.instrument('wind', true)
}
function windUp() {
  if (!winding.value) return
  winding.value = false
  if (ctl) ctl.instrument('wind', false)
}
function windKey(e) {
  if (!ctl || (e.key !== 'Enter' && e.key !== ' ') || e.repeat) return
  e.preventDefault()
  windT.forEach(clearTimeout)
  windT = [0, 1, 2, 3].map(k => setTimeout(() => { if (!ctl) return; ctl.instrument('wind', true); ctl.instrument('wind', false) }, k * 140))
}

// Chroma: the extension's demo build, fetched only when asked for (once per visit), then attached to this page
let chromaP = null
function chromaOn() {
  if (!document.getElementsByTagName('chroma-container').length) {
    const c = document.createElement('chroma-container')
    c.setAttribute('num-colors', '5')
    c.setAttribute('style', 'pointer-events: none;')
    document.body.appendChild(c)
  }
  chroma.value = 'on'
}
function tryChroma() {
  if (chroma.value !== 'idle') return
  chroma.value = 'loading'
  if (!chromaP) {
    chromaP = new Promise((res, rej) => {
      const s = document.createElement('script')
      s.src = withBase('/chroma.vendors.js')
      s.async = true
      s.onload = res
      s.onerror = () => { s.remove(); chromaP = null; rej(new Error('chroma')) }
      document.head.appendChild(s)
    })
  }
  chromaP.then(() => { if (!gone) chromaOn() }, () => { if (!gone) chroma.value = 'idle' })
}

// the chapter list: a rail on desktop, a sheet behind the Chapters button on phones
function onRailToggle(e) { railOpen.value = e.target.open }
function onRailClick(e) {
  if (phone.value && e.target.closest && e.target.closest('a[href^="#"]')) railOpen.value = false
}
function onSkip() { if (phone.value) railOpen.value = true }
function onKey(e) {
  if (e.key === 'Escape' && phone.value && railOpen.value) {
    railOpen.value = false
    const s = railEl.value && railEl.value.querySelector('summary')
    if (s && railEl.value.contains(document.activeElement)) s.focus()
  }
}
function onPhone() {
  phone.value = phoneMQ.matches
  railOpen.value = !phone.value
}

// ---------------------------------------------------------------- lifecycle
onMounted(async () => {
  document.documentElement.classList.add('mv-js')
  phoneMQ = window.matchMedia(PHONE)
  phone.value = phoneMQ.matches
  railOpen.value = !phone.value
  phoneMQ.addEventListener('change', onPhone)
  window.addEventListener('keydown', onKey)
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  let qs = null
  try { qs = new URLSearchParams(location.search) } catch (_) {}
  plateMode.value = !!(qs && qs.has('plates'))
  // a deep link skips the intro, so its opening frame would only flash
  if (location.hash.length > 1) introOK.value = false

  const main = mainEl.value
  let tour = null
  try { tour = await import('../movement/tour.js') } catch (err) { LOG(err) }
  if (gone) return
  if (tour) {
    driver = tour.createTourDriver({ root: main, stops: STOPS, reduced, onState, onActive, onLens, onExploreScroll })
  }
  const startP = driver ? Promise.resolve(driver.start()).catch(err => { LOG(err); return null }) : Promise.resolve(null)

  // no WebGL: never download three or the scene
  if (!webglOK()) { still('nogl'); return }
  // three and the scene start together; three is a separate, larger chunk only this page ever requests
  const three = import('../movement/three-ns.js')
  three.catch(() => {})
  let mod
  try { mod = await import('../movement/scene.js') } catch (err) { LOG(err); still('load'); return }
  let start = await startP
  if (gone || !stageEl.value) return
  if (plateMode.value && start == null) start = INDEX[idOf(location.hash) || 'top'] || 0
  try {
    ctl = mod.createMovement(stageEl.value, {
      ui: uiEl.value,
      three,
      stops: SCENE_STOPS,
      start,
      onReady: () => { if (!gone) live.value = true },
      onFail: kind => { if (!gone) still(kind) },
      onPick,
      onStep,
      onExplore,
      onInstrument,
      covered,
    })
  } catch (err) { LOG(err); still('load'); return }
  if (lastState) ctl.tour.set(lastState, {})
  if (lens.value) ctl.setLens(lensIds(lens.value))
})

onBeforeUnmount(() => {
  gone = true
  if (phoneMQ) phoneMQ.removeEventListener('change', onPhone)
  window.removeEventListener('keydown', onKey)
  windT.forEach(clearTimeout)
  clearTimeout(rowT)
  plateTok++
  if (driver) driver.destroy()
  if (ctl) ctl.dispose()
  driver = null
  ctl = null
  coverEls = []
  tourAtTop.value = true
  // Chroma ran "on this page"; its element goes with it (the script itself can't be unloaded)
  for (const c of Array.from(document.getElementsByTagName('chroma-container'))) c.remove()
})
</script>

<template>
  <main
    ref="mainEl"
    class="mvu vp-raw"
    data-lens=""
    :data-live="live ? '' : null"
    :data-dead="dead ? '' : null"
    :data-explore="exploring ? '' : null"
    :data-sheet="phone && railOpen ? '' : null"
    :data-plates="plateMode ? '' : null"
    :data-at="active"
  >
    <!-- ============================================================ the article -->
    <div class="mvu-track">
      <a class="mvu-skip" href="#chapters" @click="onSkip">Skip to the chapter list</a>

      <header :id="TOP.id" class="mvu-stop mvu-arrival" :data-stop="TOP.id" data-weight="arrival" data-lens="all" :data-side="TOP.side" :aria-labelledby="`${TOP.id}-h`">
        <div class="mvu-arrival-in">
          <h1 :id="`${TOP.id}-h`" class="mvu-h" tabindex="-1">{{ TOP.title }}</h1>
          <p class="mvu-sub">{{ TOP.standfirst }}</p>
          <p :id="`${TOP.id}-doors`" class="mvu-doors-l">{{ TOP.lead }}</p>
          <ul class="mvu-doors" :aria-labelledby="`${TOP.id}-doors`">
            <li v-for="k in LENS_KEYS" :key="k"><a class="mvu-door" :href="`#${LENSES[k].hash}`">{{ LENSES[k].label }}</a></li>
          </ul>
          <p class="mvu-whole"><a v-for="l in TOP.links" :key="l.href" :href="l.href">{{ l.text }}</a></p>
          <p class="mvu-cue" aria-hidden="true">{{ TOP.cue }} <span>↓</span></p>
        </div>
      </header>

      <template v-for="s in LATER" :key="s.id">
        <div
          :class="CARD[s.id] ? 'mvu-breath mvu-breath--card' : 'mvu-breath'"
          :data-for="s.id"
          :data-weight="s.weight"
          :data-breath="breathAttr(s)"
          :style="breathStyle(s)"
          :aria-hidden="CARD[s.id] ? null : 'true'"
        >
          <header v-if="CARD[s.id]" class="mvu-chapter" :aria-labelledby="`chapter-${CARD[s.id].n.toLowerCase()}`">
            <p class="mvu-eyebrow">{{ CARD[s.id].eyebrow }}</p>
            <h2 :id="`chapter-${CARD[s.id].n.toLowerCase()}`" class="mvu-chapter-h">{{ CARD[s.id].title }}</h2>
            <blockquote v-if="CARD[s.id].quote" class="mvu-quote"><p>{{ CARD[s.id].quote }}</p></blockquote>
            <p v-if="CARD[s.id].lede" class="mvu-chapter-lede">{{ CARD[s.id].lede }}</p>
          </header>
        </div>

        <section
          :id="s.id"
          class="mvu-stop"
          :data-stop="s.id"
          :data-weight="s.weight"
          :data-lens="lensAttr(s)"
          :data-side="s.side"
          :data-chapter="s.chapter"
          :data-open="opened[s.id] ? '' : null"
          :aria-labelledby="`${s.id}-h`"
        >
          <div :class="panelClass(s)">
            <span v-if="s.stamp" class="mvu-stamp mv-stamp" aria-hidden="true">{{ s.stamp }}</span>
            <p v-if="s.eyebrow" class="mvu-eyebrow">{{ s.eyebrow }}</p>
            <component :is="`h${s.level}`" :id="`${s.id}-h`" class="mvu-h" tabindex="-1">{{ s.title }}</component>
            <button
              v-if="foldable(s)"
              type="button"
              class="mvu-read mvh-js"
              :aria-expanded="opened[s.id] ? 'true' : 'false'"
              :aria-controls="`${s.id}-body`"
              @click="toggleOpen(s.id)"
            >{{ opened[s.id] ? 'Fold it' : 'Read it' }}<span class="mvu-vh">, {{ s.title }}</span></button>

            <div :id="`${s.id}-body`" class="mvu-body">
              <p v-if="s.spec.length" class="mvu-spec"><span class="mvu-spec-in"><span v-for="(x, k) in s.spec" :key="k" class="mvu-spec-i"><span class="mvu-spec-sep" :aria-hidden="k ? null : 'true'"> · </span><span><NW :t="x" /></span></span></span></p>
              <p v-if="s.role" class="mvu-role"><span class="mvu-role-k">My part</span> <span class="mvu-role-v">{{ s.role }}</span></p>
              <p v-if="s.standfirst" class="mvu-standfirst"><NW :t="s.standfirst" /></p>
              <p v-for="(p, k) in s.body" :key="`b${k}`"><NW :t="p" /></p>
              <p v-if="s.credit" class="mvu-credit">{{ s.credit }}</p>

              <!-- Results: the agency's one line, the same line the certificate on the bench carries (no figures) -->
              <template v-if="s.statement">
                <p class="mvu-statement">{{ s.statement }}</p>
                <p v-if="s.caption" class="mvu-caption">{{ s.caption }}</p>
              </template>

              <!-- Foreword: the signature, then the three routes in -->
              <template v-if="s.portrait">
                <figure class="mvu-sig">
                  <img :src="img(s.portrait.src.replace(/^\//, ''))" :alt="s.portrait.alt" width="112" height="112" loading="lazy" decoding="async" />
                  <figcaption aria-hidden="true">{{ s.signature }}</figcaption>
                </figure>
                <h3 class="mvu-routes-h">{{ s.routes.title }}</h3>
                <div class="mvu-routes">
                  <div v-for="k in LENS_KEYS" :key="k" class="mvu-route" :data-lens-route="k">
                    <h4><a :href="`#${LENSES[k].hash}`">{{ LENSES[k].label }}</a></h4>
                    <p>{{ LENSES[k].line }}</p>
                    <ol :id="LENSES[k].hash" class="mvu-route-l">
                      <li v-for="id in LENSES[k].route" :key="id"><a :href="`#${id}`">{{ short(BY_ID[id]) }}</a></li>
                    </ol>
                  </div>
                </div>
                <p class="mvu-note mvh-js">{{ s.routes.note }}</p>
              </template>

              <!-- Since 1997: the service record, line for line with the card on the bench -->
              <template v-if="s.record">
                <ol class="mvu-rec">
                  <li v-for="(m, k) in s.record" :id="`history-row-${k}`" :key="k" :class="{ 'is-hl': rowHL === k }">
                    <span class="mvu-rec-y">{{ m.y }}</span> <span class="mvu-rec-t">{{ m.t }}</span> <span class="mvu-rec-x">{{ m.x }}</span> <span class="mvu-rec-i" aria-hidden="true">E.U.</span>
                  </li>
                </ol>
                <h3 class="mvu-team-h">{{ s.team.title }}</h3>
                <p>{{ s.team.text }}</p>
              </template>

              <!-- Open source: upstream fixes and the tools I publish -->
              <template v-if="s.upstream">
                <ul class="mvu-up">
                  <li v-for="(u, k) in s.upstream" :key="k"><span class="mvu-up-p"><a v-if="u.href && (!k || s.upstream[k - 1].project !== u.project)" :href="u.href" v-bind="ext(u.href)">{{ u.project }}<span aria-hidden="true"> ↗</span></a><template v-else>{{ u.project }}</template></span> <span class="mvu-up-t"><NW :t="u.text" /></span></li>
                </ul>
                <h4 class="mvu-pub-h">{{ s.published.title }}</h4>
                <div class="mvu-pubw">
                  <ul class="mvu-pub">
                    <li v-for="p in s.published.items" :key="p.text"><a :href="p.href" v-bind="ext(p.href)">{{ p.text }}<span v-if="isExt(p.href)" aria-hidden="true"> ↗</span></a></li>
                  </ul>
                </div>
              </template>

              <!-- Work with me: a line for each reader (the active lens's is brighter), then the address -->
              <template v-if="s.email">
                <ul class="mvu-close">
                  <li v-for="k in LENS_KEYS" :key="k" :data-lens-line="k">{{ LENSES[k].close }}</li>
                </ul>
                <p class="mvu-invite">{{ s.invite }}</p>
                <p class="mvu-mail"><a :href="`mailto:${s.email}`">{{ s.email }}</a></p>
              </template>

              <!-- Materials: six groups, no years -->
              <dl v-if="s.groups" class="mvu-mat">
                <div v-for="g in s.groups" :key="g.k"><dt>{{ g.k }}</dt> <dd>{{ g.v }}</dd></div>
              </dl>

              <!-- phones: heavy panels keep the standfirst and the first paragraph; the rest waits behind this -->
              <button
                v-if="s.weight === 'heavy' && hasMore(s)"
                type="button"
                class="mvu-more-t mvh-js"
                :aria-expanded="more[s.id] ? 'true' : 'false'"
                :aria-controls="`${s.id}-more`"
                @click="toggleMore(s.id)"
              >{{ more[s.id] ? 'Less' : `More on ${s.title}` }}</button>
              <div v-if="hasMore(s)" :id="`${s.id}-more`" class="mvu-more" :data-open="more[s.id] ? '' : null">
                <p v-for="(p, k) in s.more" :key="`m${k}`"><NW :t="p" /></p>
                <div v-if="s.deeper.length" class="mvu-deeper">
                  <p v-for="(p, k) in s.deeper" :key="`d${k}`"><NW :t="p" /></p>
                </div>
                <p v-for="(p, k) in heldParas(s)" :key="`h${k}`" class="mvu-held">{{ p }}</p>
              </div>

              <p v-if="s.code" class="mvu-code"><code>{{ s.code }}</code></p>

              <!-- instruments: the crown at the escapement, the wind at the power reserve, Chroma on this page -->
              <div v-if="s.instrument" class="mvu-inst mvh-js" :data-kind="s.instrument.kind">
                <button
                  v-if="s.instrument.kind === 'brake'"
                  type="button"
                  class="mvu-inst-b"
                  :aria-pressed="brake ? 'true' : 'false'"
                  @click="toggleBrake"
                >{{ brake ? s.instrument.pressed : s.instrument.label }}</button>
                <button
                  v-else-if="s.instrument.kind === 'wind'"
                  type="button"
                  class="mvu-inst-b mvu-inst-wind"
                  :aria-pressed="winding ? 'true' : 'false'"
                  @pointerdown="windDown"
                  @pointerup="windUp"
                  @pointercancel="windUp"
                  @lostpointercapture="windUp"
                  @keydown="windKey"
                  @contextmenu.prevent
                >{{ s.instrument.label }}</button>
                <button
                  v-else-if="s.instrument.kind === 'chroma'"
                  type="button"
                  class="mvu-inst-b"
                  :aria-pressed="chroma === 'on' ? 'true' : 'false'"
                  :aria-busy="chroma === 'loading' ? 'true' : null"
                  :disabled="chroma === 'on'"
                  @click="tryChroma"
                >{{ chroma === 'on' ? s.instrument.pressed : s.instrument.label }}</button>
                <p class="mvu-inst-n">{{ s.instrument.note }}</p>
              </div>

              <ul v-if="s.links.length" class="mvu-links">
                <li v-for="l in s.links" :key="l.href"><a :href="l.href" v-bind="ext(l.href)">{{ l.text }}<span v-if="isExt(l.href)" aria-hidden="true"> ↗</span><span v-else-if="l.href === '#top'" aria-hidden="true"> ↑</span></a></li>
              </ul>
            </div>
          </div>
          <div class="mvu-dwell" aria-hidden="true"></div>
        </section>
      </template>
    </div>

    <!-- ============================================================ the stage -->
    <div ref="stageEl" class="mvu-stage">
      <picture>
        <source v-if="introOK" :media="`${MQ_INTRO} and ${MQ_TALL}`" :srcset="SRC.introTall" sizes="100vw" width="780" height="1560" />
        <source v-if="introOK" :media="MQ_INTRO" :srcset="SRC.introWide" sizes="100vw" width="1600" height="929" />
        <source :media="MQ_TALL" :srcset="SRC.tall" sizes="100vw" width="780" height="1560" />
        <img class="mvu-poster" :src="img('movement-poster.jpg')" :srcset="SRC.wide" sizes="100vw" :alt="STILL" width="1600" height="929" decoding="async" fetchpriority="high" />
      </picture>
      <img v-for="(p, k) in plates" :key="k" class="mvu-plate mvh-js" :src="p.src || undefined" :data-on="p.on ? '' : null" alt="" aria-hidden="true" decoding="async" />
      <canvas ref="cvEl" data-mv-el="cv" class="mvu-cv" aria-hidden="true" tabindex="-1" @mousedown="onCvDown"></canvas>
    </div>

    <!-- ============================================================ the controls, over the article -->
    <div ref="uiEl" class="mvu-ui">
      <div data-mv-el="callout" class="mvu-callout" aria-hidden="true" hidden>
        <svg viewBox="0 0 16 16" width="16" height="16"><circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" stroke-width="1.3" /><circle cx="8" cy="8" r="1.6" fill="currentColor" /><path :d="RETICLE_D" stroke="currentColor" stroke-width="1.3" /></svg><span></span>
      </div>
      <div data-mv-el="tip" class="mvu-tip" aria-hidden="true" hidden></div>
      <p data-mv-el="fb" class="mvu-fb" role="status" hidden></p>

      <nav id="chapters" ref="railEl" class="mvu-rail" aria-label="Chapters" tabindex="-1" @click="onRailClick">
        <div class="mvu-rail-line" aria-hidden="true">
          <span class="mvu-rail-fill" :style="{ transform: `scaleX(${INDEX[active] / LAST})` }"></span>
          <span v-for="ch in RAIL.chapters" :key="ch.c.n" class="mvu-rail-tick" :style="{ left: tickAt(ch.c.first) }"></span>
        </div>
        <details class="mvu-rail-d" :open="railOpen" @toggle="onRailToggle">
          <summary class="mvu-rail-s">Chapters</summary>
          <ol class="mvu-rail-l">
            <li class="mvu-rail-c mvu-rail-c--front">
              <ol>
                <li v-for="s in RAIL.front" :key="s.id"><a :href="`#${s.id}`" :aria-current="active === s.id ? 'location' : null"><span>{{ short(s) }}</span></a></li>
              </ol>
            </li>
            <li v-for="ch in RAIL.chapters" :key="ch.c.n" class="mvu-rail-c">
              <p class="mvu-rail-n"><span class="mvu-rail-num">{{ ch.c.n }}</span> <span class="mvu-rail-t">{{ ch.c.title }}</span></p>
              <ol>
                <li v-for="s in ch.stops" :key="s.id"><a :href="`#${s.id}`" :aria-current="active === s.id ? 'location' : null"><span>{{ short(s) }}</span></a></li>
              </ol>
            </li>
            <li class="mvu-rail-c mvu-rail-c--back">
              <ol>
                <li v-for="s in RAIL.back" :key="s.id"><a :href="`#${s.id}`" :aria-current="active === s.id ? 'location' : null"><span>{{ short(s) }}</span></a></li>
              </ol>
            </li>
          </ol>
        </details>
      </nav>

      <!-- every control is a direct child: one wrapped row at the bottom left on desktop, a top-right cluster on phones -->
      <div class="mvu-hud mvh-js">
        <p v-if="lens" class="mvu-chip"><span class="mvu-chip-in"><span class="mvu-chip-l">{{ LENSES[lens].label }}</span> <button type="button" @click="showEverything">Show everything</button></span></p>
        <div class="mvu-hud-nav">
          <button type="button" class="mvu-hb mvu-hb--ic" aria-label="Previous stop" @click="step(-1)">‹</button>
          <button type="button" class="mvu-hb mvu-hb--ic" aria-label="Next stop" @click="step(1)">›</button>
        </div>
        <button ref="lookEl" type="button" class="mvu-hb mvu-look" @click="toggleExplore">{{ exploring ? (phone ? 'Done' : 'Back to the tour') : 'Look around' }}</button>
        <button data-mv-el="flip" type="button" class="mvu-hb mvu-flip">Show the dial</button>
        <button data-mv-el="wind" type="button" class="mvu-hb mvu-hud-wind">Wind (hold)</button>
        <div class="mvu-hud-tools">
          <button data-mv-el="lamp" type="button" class="mvu-hb">Turn the lamp off</button>
          <button data-mv-el="run" type="button" class="mvu-hb" hidden>Run for 10 s</button>
        </div>
        <span data-mv-el="hint" class="mvu-hint">Scroll to follow the work · drag to look around · click a part to go to it</span>
      </div>
    </div>
  </main>
</template>

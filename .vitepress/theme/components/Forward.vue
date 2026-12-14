<script setup>
// The 'forward' layout for the four old pages. Their content now lives on the homepage, so each stub carries one
// sentence and a link. A first visit never sees it: the 0 s meta refresh and the inline head script (see
// transformPageData in config.mts) replace the location before anything renders. This replace covers SPA visits.
import { onMounted } from 'vue'
import { useData, withBase } from 'vitepress'
import { FORWARD, STOPS } from '../movement/data.js'

const { frontmatter } = useData()

// '/#frozen-crow', with an incoming fragment carried through FORWARD (an old homepage hash) or kept if it is a stop
function target() {
  const base = String(frontmatter.value.forward || '/')
  let h = ''
  try { h = decodeURIComponent(location.hash.slice(1)) } catch (_) { h = location.hash.slice(1) }
  const id = FORWARD[h] || (STOPS.some(s => s.id === h) ? h : '')
  return withBase(id ? base.replace(/#.*$/, '') + '#' + id : base)
}

onMounted(() => location.replace(target()))
</script>

<template>
  <main class="mv-forward">
    <p class="mv-forward__text">
      {{ frontmatter.forwardText }}
      <a class="mv-forward__link" :href="withBase(frontmatter.forward || '/')">{{ frontmatter.forwardLink }}</a>
    </p>
  </main>
</template>

<style scoped>
.mv-forward {
  display: grid;
  place-items: center;
  min-height: calc(100svh - var(--vp-nav-height) - 160px);
  padding: 64px 16px;
}

.mv-forward__text {
  max-width: 34ch;
  margin: 0;
  font-family: var(--mv-font-display, 'Cormorant Garamond', Georgia, serif);
  font-size: 28px;
  font-weight: 500;
  line-height: 1.3;
  text-align: center;
  color: var(--mv-text, #efe9de);
}

.mv-forward__link {
  color: var(--mv-gilt, #d9a74a);
  text-decoration: underline;
  text-decoration-thickness: 1px;
  text-underline-offset: 4px;
}

.mv-forward__link:hover,
.mv-forward__link:focus-visible {
  color: var(--mv-text, #efe9de);
}
</style>

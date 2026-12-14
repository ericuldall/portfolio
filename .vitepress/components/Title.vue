<script setup>
import { computed } from 'vue'
import { useData } from 'vitepress'
import { useSidebar } from 'vitepress/theme-without-fonts'
import Logo from './Logo.vue';
import { tourAtTop } from '../theme/movement/nav.js';

const { hasSidebar } = useSidebar();
const { frontmatter } = useData();
// On the homepage, mid-tour, the logo goes back to the arrival as a jump the tour owns (#top). A bare "/" there would
// leave VitePress pushing the old URL and then "/", and the tour re-snapping to the stop being read.
const home = computed(() => (frontmatter.value.layout === 'movement-home' && !tourAtTop.value ? '/#top' : '/'));
</script>
<template>
<div class="VPNavBarTitle" :class="{ 'has-sidebar': hasSidebar }">
    <a class="title" :href="home" aria-label="Eric Uldall, home">
      <slot name="nav-bar-title-before" />
      <Logo class="logo" />
      <slot name="nav-bar-title-after" />
    </a>
  </div>
</template>

<style scoped>
.title {
  display: flex;
  align-items: center;
  /* Fill the nav bar so the signature centres on the same line as the nav links. */
  height: var(--vp-nav-height);
  border-bottom: 1px solid transparent;
  width: 100%;
  font-size: 16px;
  font-weight: 600;
  /* The logo is drawn in currentColor: ivory at rest, gilt under the cursor. */
  color: var(--mv-text);
  transition: color 0.25s;
}

.title:hover {
  color: var(--mv-gilt);
}

.title:focus-visible {
  outline: 2px solid var(--mv-violet);
  outline-offset: -4px;
  border-radius: 6px;
}

@media (min-width: 960px) {
  .title {
    flex-shrink: 0;
  }

  .VPNavBarTitle.has-sidebar .title {
    border-bottom-color: var(--vp-c-divider);
  }
}

:deep(.logo) {
  /* The dial signature is drawn at its natural 195 x 30 on every breakpoint. */
  margin: 0 10px 0 0;
  width: 195px;
  height: auto;
}
</style>

<script setup>
// Replaces the default theme's VPNavScreenMenuLink through an alias in config.mts, so the phone menu marks the current
// page the way the desktop nav does (.active, gilt in style.css) and tells assistive tech which page it is on.
// Every nav item is now a hash on the homepage (/#history, /#contact), and a hash link never equals a page path here,
// so none is ever marked active, the same as activeMatch '^$' on the desktop nav.
import { computed, inject } from 'vue'
import { useData } from 'vitepress'
import VPLink from 'vitepress/dist/client/theme-default/components/VPLink.vue'

const props = defineProps({
  item: Object
})

const { page } = useData()
const closeScreen = inject('close-screen', () => {})

// '/projects' or '/projects.html' against 'projects.md'
const norm = (p) => '/' + p.replace(/^\//, '').replace(/(index)?\.(md|html)$/, '').replace(/\/$/, '')
const active = computed(() => !!props.item.link && !/^[a-z]+:/i.test(props.item.link) && norm(props.item.link) === norm(page.value.relativePath))
</script>

<template>
  <VPLink
    class="VPNavScreenMenuLink"
    :class="{ active }"
    :href="item.link"
    :target="item.target"
    :rel="item.rel"
    :aria-current="active ? 'page' : null"
    @click="closeScreen"
  >
    {{ item.text }}
  </VPLink>
</template>

<style scoped>
.VPNavScreenMenuLink {
  display: block;
  border-bottom: 1px solid var(--vp-c-divider);
  padding: 12px 0 11px;
  line-height: 24px;
  font-size: 14px;
  font-weight: 500;
  color: var(--vp-c-text-1);
  transition: border-color 0.25s, color 0.25s;
}

.VPNavScreenMenuLink:hover {
  color: var(--vp-c-brand-1);
}
</style>

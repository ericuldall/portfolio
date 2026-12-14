<script setup>
// Replaces the default theme's VPFooter through an alias in config.mts.
// The message and copyright still come from themeConfig.footer.
import { useData } from 'vitepress'
import { useSidebar } from 'vitepress/theme-without-fonts'

const { theme, frontmatter } = useData()
const { hasSidebar } = useSidebar()
</script>

<template>
  <footer
    v-if="theme.footer && frontmatter.footer !== false"
    class="VPFooter mv-footer"
    :class="{ 'has-sidebar': hasSidebar }"
  >
    <div class="mv-footer__inner">
      <div class="mv-footer__rim">
        <span class="mv-footer__engraving">Eric Uldall &middot; Orange County &middot; Since 1997</span>
      </div>
      <p v-if="theme.footer.message" class="mv-footer__message" v-html="theme.footer.message"></p>
      <p v-if="theme.footer.copyright" class="mv-footer__copyright" v-html="theme.footer.copyright"></p>
    </div>
  </footer>
</template>

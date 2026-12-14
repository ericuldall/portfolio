// https://vitepress.dev/guide/custom-theme
import { defineAsyncComponent } from 'vue'
// The site sets type in Inter Tight, IBM Plex Mono and Cormorant Garamond (one Google Fonts link in
// config.mts), so the default theme's bundled Inter is left out.
import Theme from 'vitepress/theme-without-fonts'
import './style.css'

export default {
  extends: Theme,
  enhanceApp({ app, router }) {
    // The homepage's tour owns its own hashes, Back and Forward (tour.js). On a popstate that stays on the page VitePress
    // would reload the route and then scroll to its own offset after an async load, and the default theme's skip link
    // would take focus (scrolling to the top) whenever that reload touches the route. While the tour is on the page,
    // a same-page load is left to it.
    const prev = router.onBeforePageLoad
    router.onBeforePageLoad = async (href: string) => {
      // (main.mvu[data-tour] exists only once the tour has started, never during the first load and hydration)
      if (typeof document !== 'undefined' && document.querySelector('main.mvu[data-tour]')) {
        try {
          const path = new URL(href, location.href).pathname
          if (path === location.pathname && path === router.route.path) return false
        } catch (_) {}
      }
      return prev ? prev(href) : undefined
    }
    // The Movement homepage. index.md picks it with `layout: movement-home`; VPContent renders any
    // unknown layout name as a globally registered component, so the nav and footer stay.
    // Async on purpose: VitePress modulepreloads every dynamic import of the app chunk on every page,
    // so the component's own import() of the scene and three must live in a chunk of its own.
    // It is still rendered at build time (SSR) and hydrated once its chunk is in.
    app.component('movement-home', defineAsyncComponent(() => import('./components/HomeMovement.vue')))
    // The four old pages are stubs on `layout: forward`: one sentence, a link, and a replace into the homepage.
    app.component('forward', defineAsyncComponent(() => import('./components/Forward.vue')))
  }
}

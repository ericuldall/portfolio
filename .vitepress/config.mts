import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitepress'
import { CONTACT, FORWARD, STOPS } from './theme/movement/data.js'

const SITE_URL = 'https://ericuldall.com'

// The Movement identity is a dark watchmaker's bench, so there is no light theme
// to switch to. Keep this in step with --mv-bench in theme/style.css.
const BENCH = '#1a1916'

const SITE_DESCRIPTION = 'Engineer and co-founder of Frozen Crow in Orange County. I build the layer a business runs on, from ad platforms and AI agents to the infrastructure under them.'
const HOME_TITLE = 'Eric Uldall · Engineer and founder'

// One request for all three families. Display serif, body sans and the mono
// used for engraved labels. Keep the weights in step with style.css. The serif
// italics serve the signature and the service card's initials; the browser
// only downloads a face once some text on the page uses it.
const FONTS_URL =
  'https://fonts.googleapis.com/css2' +
  '?family=Cormorant+Garamond:ital,wght@0,500;0,600;1,500;1,600' +
  '&family=IBM+Plex+Mono:wght@400;500' +
  '&family=Inter+Tight:wght@400;500;600' +
  '&display=swap'

// Folding, parking and the More toggles on the homepage apply only under html.mv-js, so a visit without
// JavaScript reads every panel unfolded over the poster.
const MV_JS = "document.documentElement.classList.add('mv-js')"

// The old pages forward into the homepage. This runs before anything renders and carries an incoming fragment
// through FORWARD (an old homepage hash) or keeps it when it is a stop; otherwise it lands on the stub's own stop.
const STOP_IDS = STOPS.map(s => s.id)
const forwardScript = (stop: string) =>
  `(function(){var F=${JSON.stringify(FORWARD)},S=${JSON.stringify(STOP_IDS)},h=location.hash.slice(1);` +
  `try{h=decodeURIComponent(h)}catch(e){}` +
  `location.replace('/#'+(F[h]||(S.indexOf(h)>-1?h:${JSON.stringify(stop)})))})()`

// Structured data for the homepage: who I am, and the works the tour visits (every stop with a public site).
const jsonLd = (() => {
  const works = STOPS.filter(s => s.url)
  const data = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Person',
        '@id': `${SITE_URL}/#person`,
        name: 'Eric Uldall',
        url: `${SITE_URL}/`,
        image: `${SITE_URL}/eric-uldall.jpg`,
        jobTitle: 'Co-founder and principal engineer',
        email: `mailto:${CONTACT.email}`,
        worksFor: { '@type': 'Organization', name: 'Frozen Crow', url: 'https://frozencrow.com' },
        // the two current roles Eric confirmed: SVP of Technology at AlfredCare, AI safety consultant to ioLite Labs
        affiliation: [
          { '@type': 'Organization', name: 'AlfredCare', url: 'https://alfredcare.ai' },
          { '@type': 'Organization', name: 'ioLite Labs', url: 'https://iolitelabs.com' },
        ],
        homeLocation: { '@type': 'Place', name: 'Orange County, CA' },
        sameAs: ['https://github.com/ericuldall'],
      },
      {
        '@type': 'ItemList',
        '@id': `${SITE_URL}/#work`,
        name: 'Work',
        numberOfItems: works.length,
        itemListElement: works.map((s, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          item: {
            '@type': s.id === 'frozen-crow' ? 'Organization' : 'CreativeWork',
            '@id': `${SITE_URL}/#${s.id}`,
            name: s.title,
            url: `${SITE_URL}/#${s.id}`,
            sameAs: s.url,
          },
        })),
      },
    ],
  }
  // safe inside <script>: no '</script>' can close it early
  return JSON.stringify(data).replace(/</g, '\\u003c')
})()

// https://vitepress.dev/reference/site-config
export default defineConfig({
  title: "Eric Uldall",
  titleTemplate: ':title · Eric Uldall',
  description: SITE_DESCRIPTION,
  appearance: 'force-dark',
  head: [
    ['script', {}, MV_JS],
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    ['link', { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon-32.png' }],
    ['link', { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' }],
    ['meta', { name: 'theme-color', content: BENCH }],
    ['meta', { name: 'color-scheme', content: 'dark' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.googleapis.com' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' }],
    ['link', { rel: 'stylesheet', href: FONTS_URL }],
    // Crawlers don't run JS, so social preview tags stay literal here.
    // og:title, og:description and og:url are added per page in transformHead below.
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:site_name', content: 'Eric Uldall' }],
    ['meta', { property: 'og:image', content: `${SITE_URL}/movement-og.jpg` }],
    ['meta', { property: 'og:image:type', content: 'image/jpeg' }],
    ['meta', { property: 'og:image:width', content: '1200' }],
    ['meta', { property: 'og:image:height', content: '630' }],
    ['meta', { property: 'og:image:alt', content: 'A hand-wound watch movement on a watchmaker’s bench' }],
    ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
    ['meta', { name: 'twitter:image', content: `${SITE_URL}/movement-og.jpg` }],
  ],
  // The forward stubs get their replace script first in <head>, ahead of their meta refresh. Here rather than in
  // each .md file so FORWARD and the stop ids have one source.
  transformPageData(pageData) {
    const fm = pageData.frontmatter
    if (fm.layout !== 'forward' || !fm.forward) return
    const stop = String(fm.forward).replace(/^.*#/, '')
    return { frontmatter: { ...fm, head: [['script', {}, forwardScript(stop)], ...(fm.head || [])] } }
  },
  // The 404 page's description is the default theme's 'Not Found'; it gets a line of mine instead.
  transformHtml(html, id) {
    if (!/(^|\/)404\.html$/.test(id)) return
    return html.replace('<meta name="description" content="Not Found">', '<meta name="description" content="That page isn’t here. Everything I’ve built is on the homepage now.">')
  },
  // Each page shares under its own title and description (frontmatter `description`, else the site's).
  // cleanUrls is off and every internal link ends in .html, so the shared URL does too. The stubs are noindex and
  // canonical to the homepage, so they share as the homepage.
  transformHead({ pageData }) {
    if (pageData.isNotFound) return
    const home = /(^|\/)index\.md$/.test(pageData.relativePath)
    const stub = pageData.frontmatter.layout === 'forward'
    const path = home || stub ? '' : pageData.relativePath.replace(/\.md$/, '.html')
    const title = home || !pageData.title ? HOME_TITLE : `${pageData.title} · Eric Uldall`
    const description = pageData.frontmatter.description || SITE_DESCRIPTION
    const tags: [string, Record<string, string>, string?][] = [
      ['meta', { property: 'og:title', content: title }],
      ['meta', { property: 'og:description', content: description }],
      ['meta', { property: 'og:url', content: `${SITE_URL}/${path}` }],
      ['meta', { name: 'twitter:title', content: title }],
      ['meta', { name: 'twitter:description', content: description }],
    ]
    if (home) {
      tags.push(['link', { rel: 'canonical', href: `${SITE_URL}/` }])
      tags.push(['script', { type: 'application/ld+json' }, jsonLd])
    }
    return tags
  },
  themeConfig: {
    // https://vitepress.dev/reference/default-theme-config
    // Every item is a hash on the one page, so none is ever marked active ('^$' matches no path).
    nav: [
      {
        text: 'Work',
        activeMatch: '^$',
        items: [
          { text: 'For marketing leaders', link: '/#for-marketing', activeMatch: '^$' },
          { text: 'For technology leaders', link: '/#for-technology', activeMatch: '^$' },
          { text: 'For AI leaders', link: '/#for-ai', activeMatch: '^$' },
          { text: 'The whole tour', link: '/#foreword', activeMatch: '^$' },
        ]
      },
      { text: 'About', link: '/#history', activeMatch: '^$' },
      { text: 'Contact', link: '/#contact', activeMatch: '^$' },
    ],

    sidebar: [
    ],

    // the 404 page, in my words instead of the default theme's
    notFound: {
      code: '404',
      title: 'Nothing on the bench here',
      quote: 'I couldn’t find that page. Everything I’ve built lives on the homepage now, one part at a time.',
      linkLabel: 'Go to the homepage',
      linkText: 'Back to the movement',
    },

    socialLinks: [
      { icon: 'github', link: 'https://github.com/ericuldall' }
    ],
    // Footer.vue renders both with v-html, so the source link stays a link.
    footer: {
      message: 'Set in Cormorant Garamond, Inter Tight and IBM Plex Mono. The movement is drawn live with Three.js, and the site runs on VitePress. <a href="https://github.com/ericuldall/portfolio" target="_blank" rel="noopener">Source on GitHub</a>',
      copyright: '© Eric Uldall'
    }
  },
  // Vue hydrates the server-rendered homepage straight onto its hoisted static vnodes and keeps their `.el`, so after the
  // first SPA visit away from a directly loaded homepage one detached copy of its DOM stays reachable. Without hoisting,
  // every vnode belongs to its render and goes with the unmounted page. The site is small enough not to need hoisting.
  vue: {
    template: {
      compilerOptions: { hoistStatic: false }
    }
  },
  vite: {
    build: {
      // three.js r128 lands in one chunk of about 580 kB. Only the homepage
      // loads it, through a dynamic import after mount, so the default 500 kB
      // warning has nothing to act on.
      chunkSizeWarningLimit: 800
    },
    resolve: {
      alias: [
        {
          find: /^.*\/VPNavBarTitle\.vue$/,
          replacement: fileURLToPath(
            new URL('./components/Title.vue', import.meta.url)
          )
        },
        {
          find: /^.*\/VPNavScreenMenuLink\.vue$/,
          replacement: fileURLToPath(
            new URL('./components/NavScreenMenuLink.vue', import.meta.url)
          )
        },
        {
          find: /^.*\/VPFooter\.vue$/,
          replacement: fileURLToPath(
            new URL('./components/Footer.vue', import.meta.url)
          )
        }
      ]
    }
  }
})

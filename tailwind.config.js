/** @type {import('tailwindcss').Config} */
module.exports = {
  // Scoped deliberately. A bare "./**/*.js" also swept public/chroma.vendors.js
  // and .vitepress/cache, and Tailwind extracted junk class names out of the
  // minified bundle — which surfaced as css-syntax-error warnings at build time.
  content: [
    "./*.md",
    "./.vitepress/components/**/*.vue",
    "./.vitepress/theme/**/*.{vue,ts,js}",
    // The 3D scene uses no utilities, and its prose would only produce stray
    // classes (blur, ring, hidden and so on).
    "!./.vitepress/theme/movement/**",
  ],
  theme: {
    extend: {
      // The Movement tokens live as CSS variables in .vitepress/theme/style.css.
      // These names just point at them, e.g. `text-mv-gilt` or `font-display`.
      colors: {
        mv: {
          bench: 'var(--mv-bench)',
          deep: 'var(--mv-deep)',
          line: 'var(--mv-line)',
          text: 'var(--mv-text)',
          muted: 'var(--mv-muted)',
          faint: 'var(--mv-faint)',
          violet: 'var(--mv-violet)',
          'violet-text': 'var(--mv-violet-text)',
          gilt: 'var(--mv-gilt)',
          'gilt-light': 'var(--mv-gilt-light)',
          ruby: 'var(--mv-ruby)',
          paper: 'var(--mv-paper)',
          ink: 'var(--mv-ink)',
          'ink-muted': 'var(--mv-ink-muted)',
        },
      },
      fontFamily: {
        sans: ['var(--mv-font-body)'],
        display: ['var(--mv-font-display)'],
        mono: ['var(--mv-font-mono)'],
      },
    },
  },
  plugins: [],
}

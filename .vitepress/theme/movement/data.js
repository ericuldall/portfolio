// One source of truth for the homepage. The article (HomeMovement.vue, rendered at build time), the 3D movement
// (scene.js: the certificate, the service card, tooltips and callout labels), the tour driver (tour.js) and the
// JSON-LD in config.mts all read from here, so the canvas never holds the only copy of anything.
// Pure data: safe to import on the server and on every page.

export const host = u => u.replace(/^https?:\/\//, '').replace(/\/$/, '')

// Eric approved publishing this address; it is the only email anywhere on the site (the close, the mailto link, the
// engraved case rim in scene.js and the JSON-LD in config.mts).
export const CONTACT = { email: 'eric@frozencrow.com', github: 'https://github.com/ericuldall' }

// Lines that wait for Eric’s confirmation stay in the source and render only when this is true.
// While it is false they are compiled out of the bundle (`SHOW_HELD ? [...] : held(n)` folds at build time), so no
// held line ships anywhere in dist. held(n) keeps the count, so `stop.held.length` still says how many are waiting.
export const SHOW_HELD = false
const held = n => Array(n).fill(null)

// the one-line note over the poster when the live movement can’t run
export const MV_NOTE = {
  nogl: 'Your browser can’t run the 3D movement, so this is a still of it.',
  load: 'The 3D movement didn’t load, so this is a still of it.',
  lost: 'The 3D movement stopped running, so this is a still of it.',
}

// The three readers the tour can fold itself down for. `hash` is the lens entry (#for-marketing),
// `route` is the "Where to start" list in the foreword, and `close` is that reader’s line in Work with me.
export const LENSES = {
  marketing: {
    label: 'For marketing leaders',
    line: "What the agency side does, the ad and email platforms behind it, and AI that answers new leads.",
    hash: 'for-marketing',
    route: ['frozen-crow', 'optimus', 'carrier-crow', 'results', 'wp-mcp', 'franfunnel', 'wading', 'contact'],
    close: "If you lead marketing, I’ll build the system behind your campaigns and show you what it returns.",
  },
  technology: {
    label: 'For technology leaders',
    line: 'The platforms, the infrastructure under them, and the tools I publish.',
    hash: 'for-technology',
    route: ['frozen-crow', 'agent-vault', 'alfredcare', 'api-core', 'monogit', 'local-hud', 'restoration-media', 'open-source', 'contact'],
    close: "If you run engineering, I’ll work inside your platform with your team.",
  },
  ai: {
    label: 'For AI leaders',
    line: 'Redefining AI development, with agents that get real access and a person in charge, and AI shipped in healthcare, sales and language learning.',
    hash: 'for-ai',
    route: ['frozen-crow', 'optimus', 'agent-vault', 'wp-mcp', 'alfredcare', 'franfunnel', 'wading', 'monogit', 'local-hud', 'contact'],
    close: "If you’re putting agents into production, I’ll help you give them real access without handing them the keys.",
  },
}

// Seven chapters. inStop: the chapter’s H2 is the title of its first stop; otherwise a title card rides through the
// breath before that stop.
export const CHAPTERS = [
  { n: 'I', title: 'Frozen Crow', eyebrow: 'I · Balance and hairspring', first: 'frozen-crow', inStop: true },
  {
    n: 'II', title: 'Redefining AI development', eyebrow: 'II · Agents in production', first: 'agent-vault', inStop: false,
    quote: "I’m more interested in the plumbing than the demo. I want to know what happens when the model is wrong, who takes over, and how the work stays in sync with the systems a business already trusts.",
    lede: 'I build with AI coding agents. I direct them, decide what they may touch and review what they ship. agent-vault exists because that control needed a tool, and its Rust port was planned and coordinated across parallel AI worker agents.',
  },
  { n: 'III', title: 'AI in front of people', eyebrow: 'III · On the dial', first: 'on-the-dial', inStop: true },
  { n: 'IV', title: 'The layer underneath', eyebrow: 'IV · Under the bridges', first: 'underneath', inStop: true },
  {
    n: 'V', title: 'Complications', eyebrow: 'V · On the bench', first: 'snackos', inStop: false,
    lede: 'Watchmakers call anything a watch does beyond telling the time a complication. The game in the sea aperture was one. These three sit on the bench.',
  },
  { n: 'VI', title: 'Since 1997', eyebrow: 'VI · Service record', first: 'history', inStop: true },
  { n: 'VII', title: 'Work with me', eyebrow: 'VII · Engraved on the case rim', first: 'contact', inStop: true },
]

// The certificate on the bench and the Results panel carry one line and no numbers (Eric's call: the agency figures
// are gone everywhere). The scene sets `line` on the certificate's right leaf under `title`, with RESULTS_FOOT below.
export const MV_RESULTS = { title: 'Performance', line: 'We grow the KPIs that make businesses work.' }
export const RESULTS_FOOT = 'FROZEN CROW · MARKETING AND I.T.'

// The service record: ten lines, mirrored between the 3D service card and li#history-row-<index> in the history panel.
const MILES_BASE = [
  { y: '1997', t: 'First build', x: "My older brother’s HTML reference, and Notepad." },
  { y: '2004', t: 'Server side', x: 'PHP, from a friend in high school.' },
  { y: '2014', t: 'Restoration Media', x: 'Software engineer, then lead DevOps.' },
  { y: '2016', t: 'Amino', x: 'A live CSS editor, made with a design partner.' },
  { y: '2019', t: 'Frozen Crow', x: 'Co-founded in October with my partners.' },
  { y: '2022', t: 'Chroma', x: 'Color palettes, made with the same partner.' },
  { y: '2025', t: 'FranFunnel', x: 'Consulting on the engagement engine and CRM integrations.' },
  { y: '2026', t: 'Spring', x: 'monogit and Optimus.' },
  { y: '2026', t: 'Summer', x: 'Wading, Catch Fishies and snackOS.' },
  { y: '2026', t: 'Fall', x: 'agent-vault and local.hud, and Wading opens to everyone.' },
]
// held until confirmed: the 2025 line naming AlfredCare
const MILES_HELD = SHOW_HELD ? { 6: { t: 'FranFunnel and AlfredCare', x: 'Consulting on FranFunnel, and the current AlfredCare platform.' } } : {}
export const MILES = MILES_BASE.map((m, i) => Object.assign({}, m, MILES_HELD[i] || {}))

// Upstream fixes, shown at the oiler.
// each project's own pull requests, as the old Open Source page linked them
const PRS = repo => `https://github.com/${repo}/pulls?q=is%3Apr+author%3Aericuldall+is%3Aclosed`
export const UPSTREAM = [
  { project: 'Mailtrain', href: PRS('Mailtrain-org/mailtrain'), text: 'Fixed a bug that sent subscribers duplicate campaign emails.' },
  { project: 'Mailtrain', href: PRS('Mailtrain-org/mailtrain'), text: 'Improved error handling for content URLs, so campaigns stop getting stuck mid-send.' },
  { project: 'Google Cloud Node', href: PRS('googleapis/google-cloud-node'), text: 'Sped up FQDN resolution for internal services on systems with many ndots to check.' },
  { project: 'Google Cloud Node', href: PRS('googleapis/google-cloud-node'), text: 'Allowed keep-alive on the request agent to cut latency under heavy load.' },
  { project: 'Grafana', href: PRS('grafana/grafana'), text: 'Added organization support for Google login.' },
]

// The tools I publish. In-page links go back to their stops; this site goes to its source.
export const PUBLISHED = [
  { text: 'agent-vault', href: '#agent-vault' },
  { text: 'local.hud', href: '#local-hud' },
  { text: 'monogit', href: '#monogit' },
  { text: '@frozencrow/api-core', href: '#api-core' },
  { text: 'K8s Scheduled Scaler', href: '#restoration-media' },
  { text: 'This site', href: 'https://github.com/ericuldall/portfolio' },
]

// Back matter: every tool listed once, no years. Rust, Swift, Expo and Temporal are held until confirmed.
export const MATERIALS = [
  { k: 'Languages', v: SHOW_HELD ? 'JavaScript, TypeScript, PHP, HTML and CSS, Rust and Swift, with some Go and Python' : 'JavaScript, TypeScript, PHP, HTML and CSS, with some Go and Python' },
  { k: 'Front end', v: 'Vue, React, Tailwind, Vite, Three.js' },
  { k: 'Mobile', v: SHOW_HELD ? 'React Native, Expo and NativeScript, and the release side: signing, store review and staged rollouts on the App Store and Google Play' : 'React Native and NativeScript, and the release side: signing, store review and staged rollouts on the App Store and Google Play' },
  { k: 'Server', v: SHOW_HELD ? 'Node.js, Feathers, Koa, Temporal, WordPress, Apache, Nginx' : 'Node.js, Feathers, Koa, WordPress, Apache, Nginx' },
  { k: 'Data', v: 'MongoDB, MySQL, BigQuery, Elasticsearch, CouchDB, Neo4j' },
  { k: 'Infrastructure', v: 'Kubernetes, Docker, Google Cloud, AWS, GitHub Actions' },
  { k: 'AI', v: 'LLM agents with human hand-off, MCP servers, two-way CRM sync' },
]

// Old homepage hashes (ids, no '#') and where they live now.
export const FORWARD = {
  parts: 'frozen-crow',
  'show-barrel': 'api-core',
  'show-train': 'monogit',
  'show-escapement': 'agent-vault',
  'show-balance': 'frozen-crow',
  'show-regulator': 'optimus',
  'show-jewels': 'carrier-crow',
  'show-screws': 'chroma',
  'show-crown': 'wp-mcp',
  'show-seconds': 'franfunnel',
  'show-sea': 'catch-fishies',
  'show-card': 'history',
  'show-cert': 'results',
}

/*
 * The long take, in order. One entry per stop; the page renders a breath before every stop after #top, then the stop.
 *   id          stable hash
 *   chapter     'I'..'VII', or null for the front and back matter
 *   weight      arrival | heavy | medium | light | opener | back (sets the breath and dwell heights)
 *   breath      'long' adds 15vh to the weight’s breath; a number sets it outright (vh, desktop)
 *   lens        'all', or the lenses that keep the stop at full weight ([] folds it in every lens)
 *   side        the panel’s side: left | right | center (the scene offsets the subject away from it)
 *   part        the scene part the stop stands for (lens roll call); callout: the in-world label
 *   label       short name for the chapter rail (defaults to title)
 *   level       heading level: 1 (the page), 2 (foreword, chapters, back matter) or 3 (a work)
 *   spec[]      engraved meta, set as a dotted mono run
 *   role        my part in the work (Eric's confirmed titles), set on a line of its own under the spec
 *   body[]      always shown; more[] collapses behind 'More on <name>' on phones (with deeper[], credit and held[])
 *   deeper[]    the paragraphs tied to the Detail shot
 *   held[]      waiting for confirmation (see SHOW_HELD)
 *   instrument  { kind: brake | wind | chroma, label, pressed?, note }
 *   url         the work’s public site (JSON-LD sameAs)
 */
const S = o => Object.assign({
  chapter: null, breath: null, lens: 'all', side: 'left', part: null, callout: null, eyebrow: null, label: null, level: 3,
  spec: [], role: null, standfirst: null, body: [], more: [], deeper: [], credit: null, held: [], links: [], code: null, instrument: null, url: null,
}, o)

export const STOPS = [
  S({
    id: 'top', weight: 'arrival', side: 'center', level: 1,
    title: 'Eric Uldall',
    standfirst: 'Engineer and co-founder of Frozen Crow. Each part of this movement stands for a piece of my work, and it keeps Orange County time.',
    lead: 'Start with what you lead',
    links: [{ href: '#foreword', text: 'Or take the whole tour' }],
    cue: 'Scroll to go in',
  }),
  S({
    id: 'foreword', weight: 'medium', breath: 'long', level: 2, label: 'Foreword',
    eyebrow: 'Calibre EU-1997 · Orange County, CA',
    title: 'I build the layer a business runs on, and I keep it running.',
    body: [
      'In 1997 my older brother left a giant HTML reference lying around the house. I was ten. I opened Notepad and started typing. A few years later a friend in high school showed me PHP, and my websites turned into applications.',
      "Most of what I make sits underneath something else. A brand’s ads depend on the engine that renders, tests and rotates them. A clinic’s claim depends on the note written in the room. A coding agent can be trusted near a real API key only when something else holds the key. That layer is where I like to work.",
      "Since October 2019 I’ve done that work at Frozen Crow, the marketing and I.T. agency I co-founded with my partners. I’m also SVP of Technology at AlfredCare, and an AI safety consultant to ioLite Labs, where I wrote and maintain agent-vault. In 2026 most of the work has been about letting AI into the systems a business already runs, with a person deciding what it may touch. Keep scrolling and the camera follows it in the order I’d show it to you.",
    ],
    signature: 'Eric Uldall',
    portrait: { src: '/eric-uldall.jpg', alt: 'Eric Uldall' },
    routes: { title: 'Where to start', note: 'Pick one and the tour folds the other stops down to a line. You can open any of them.' },
  }),

  // ---------------------------------------------------------------- I
  S({
    id: 'frozen-crow', chapter: 'I', weight: 'heavy', side: 'right', part: 'balance', callout: 'I · BALANCE · FROZEN CROW', level: 2,
    eyebrow: 'I · Balance and hairspring',
    title: 'Frozen Crow',
    spec: ['Co-founder and principal engineer', 'Orange County, CA'],
    standfirst: "My partners and I started Frozen Crow in October 2019. COVID arrived a few months later. We stuck together, and we’re still building it.",
    body: ['Frozen Crow is a marketing and I.T. agency. One side of the shop runs strategy and campaigns. The other side builds the applications and infrastructure behind them, and I own that side. That covers client web and mobile applications from architecture through deployment, the data and analytics pipelines, the I.T. and communications backbone, and the products we sell under our own name.'],
    deeper: ["The balance sets the beat for the whole watch, and the bridge that holds it is engraved with the shop’s name. The next two parts are Frozen Crow products, and so are several further in."],
    links: [{ href: 'https://frozencrow.com', text: 'frozencrow.com' }],
    url: 'https://frozencrow.com',
  }),
  S({
    id: 'optimus', chapter: 'I', weight: 'heavy', lens: ['marketing', 'ai'], side: 'right', part: 'regulator', callout: 'I · REGULATOR · OPTIMUS',
    eyebrow: 'I · Regulator',
    title: 'Optimus',
    spec: ['A Frozen Crow product', 'Live, by application', 'Meta ads, Instagram, Facebook, Google Merchant Center and in-store screens'],
    standfirst: "Optimus writes, renders, tests and rotates a brand’s Meta ads from one brand kit, then runs its organic Instagram and Facebook posts and its in-store screens from the same source of truth.",
    body: ["A regulator adjusts the rate while the watch keeps running, and this one sits on the Frozen Crow bridge. Optimus adjusts a campaign the same way. The brand sets the rules, such as a CTR floor, how many impressions an ad gets before it’s judged and how many stay live, and rotation retires the ads that miss. Each result is credited to the concept the ad came from, so performance rolls up to the idea. A dry run shows what rotation would do right now before it does anything."],
    deeper: ["The part I’d show an AI leader first is what it won’t say. Offers, prices, ratings and proof come only from the brand kit or the product feed. A draft that invents a person, a past event or a result is caught and rewritten. New ads land as drafts, and letting them go live on their own is a switch the brand turns on per campaign. Its MCP server lets Claude and other AI tools read campaigns and lint copy, and it can never spend, publish or pause."],
    credit: 'I architected and built Optimus at Frozen Crow, from the rendering engine to the infrastructure it runs on.',
    links: [{ href: 'https://optimusads.ai', text: 'optimusads.ai' }],
    url: 'https://optimusads.ai',
  }),
  S({
    id: 'carrier-crow', chapter: 'I', weight: 'medium', lens: ['marketing'], side: 'left', part: 'jewels', callout: 'I · JEWELS · CARRIER CROW',
    eyebrow: 'I · Jewels',
    title: 'Carrier Crow',
    spec: ['A Frozen Crow product', 'Cloud email'],
    standfirst: 'Our cloud email platform. People build lists, design templates, send campaigns and read the metrics that come back.',
    body: ["There are seventeen jewels in this movement, and every wheel turns on one. Nobody looks at them. Carrier Crow’s deliverability and reporting do that job for every campaign sent through it. In 2023 and 2024 we put serious work into what our users can do with email."],
    links: [{ href: 'https://carriercrow.com', text: 'carriercrow.com' }],
    url: 'https://carriercrow.com',
  }),
  S({
    id: 'results', chapter: 'I', weight: 'medium', breath: 70, lens: ['marketing'], side: 'left', part: 'cert', callout: 'I · CERTIFICATE · FROZEN CROW', label: 'Certificate',
    eyebrow: 'I · Certificate of performance',
    title: "What we’re measured by",
    statement: MV_RESULTS.line,
  }),

  // ---------------------------------------------------------------- II
  S({
    id: 'agent-vault', chapter: 'II', weight: 'heavy', breath: 70, lens: ['technology', 'ai'], side: 'right', part: 'escapement', callout: 'II · ESCAPEMENT · AGENT-VAULT',
    eyebrow: 'II · Escapement',
    title: 'agent-vault',
    // confirmed by Eric: AI safety consultant at ioLite Labs; he wrote and maintains agent-vault
    spec: ['Published by ioLite Labs', 'Free under Apache 2.0', 'macOS, Linux and Windows', 'Version 0.9, December 2026'],
    role: 'AI safety consultant, author and maintainer',
    standfirst: 'Your coding agent never holds a credential. It sends a placeholder, and the vault swaps in the real secret only where that credential belongs, only for a destination you allowed, then scrubs it from every response.',
    body: ['The escapement lets the train advance one tooth at a time, and only when the pallet allows it. agent-vault meters an agent the same way. Each use of a placeholder is spent before the first byte goes upstream. An agent can ask for a session or propose a new credential, and a person approves it with a passphrase or Touch ID and types the key in themselves.'],
    more: ["It’s built for prompt injection. A placeholder smuggled into a comment, percent-encoded, unicode-escaped or base64-encoded is refused before any connection opens. A panic control revokes every session at once, and the audit log is hash-chained, so a trimmed ending shows. Agents connect over MCP from Claude Code, Cursor, Gemini or Codex. A Mac companion lives in the notch, a Windows companion lives in the tray, and ioLite Browser lets an agent sign in to websites while the passwords and session cookies stay in the vault."],
    deeper: ['I wrote the first version in JavaScript and moved it to Rust and SQLite without changing anything a caller can see. A mutation check switches off each critical protection in turn and fails unless a test notices, across 816 entries. The README lists its own limits, and at version 0.x only credentials you can rotate belong in it.'],
    instrument: {
      kind: 'brake',
      label: 'Pull the crown and stop the balance',
      pressed: 'Push the crown in',
      note: 'Pulling the crown swings a lever onto the balance, and the whole movement stops. The panic control does the same to every agent session.',
    },
    links: [
      { href: 'https://iolitelabs.com/agent-vault', text: 'iolitelabs.com/agent-vault' },
      { href: 'https://github.com/CrimsonWorks-Inc/agent-vault', text: 'Source on GitHub' },
    ],
    url: 'https://iolitelabs.com/agent-vault',
  }),
  S({
    id: 'wp-mcp', chapter: 'II', weight: 'medium', lens: ['marketing', 'ai'], side: 'left', part: 'crown', callout: 'II · CROWN · WP MCP CONNECTOR',
    eyebrow: 'II · Crown and keyless works',
    title: 'WP MCP Connector',
    spec: ['A Frozen Crow product', 'v2, 2026', 'Works with Claude, Cursor and Windsurf'],
    standfirst: 'A WordPress plugin that turns any site into an MCP server, so an AI assistant can read and build the site directly.',
    body: ['The crown is the one way into a sealed watch. On a WordPress site built with a page builder, the layouts are the sealed part. WP MCP Connector works in whichever builder the site already uses, from Elementor and Divi to Bricks and Gutenberg, and writes each layout back in the encoding the builder stored it in. Giving an agent write access to a live site is a security decision, so file access is scoped and audit-logged, API keys are 256-bit and compared in constant time, and access can be limited to a list of IP addresses.'],
    links: [{ href: 'https://wpmcp.frozencrow.com', text: 'wpmcp.frozencrow.com' }],
    url: 'https://wpmcp.frozencrow.com',
  }),

  // ---------------------------------------------------------------- III
  S({
    id: 'on-the-dial', chapter: 'III', weight: 'opener', side: 'center', part: 'dial', level: 2,
    eyebrow: 'III · On the dial',
    title: 'AI in front of people',
    body: ['Turn the movement over. The dial is the side people read, and three of its parts are AI that works with clinic staff, franchise prospects and language learners.'],
  }),
  S({
    id: 'alfredcare', chapter: 'III', weight: 'heavy', lens: ['technology', 'ai'], side: 'left', part: 'date', callout: 'III · DAY-DATE · ALFREDCARE',
    eyebrow: 'III · Day-date window',
    title: 'AlfredCare',
    // confirmed by Eric: SVP of Technology at AlfredCare
    spec: ['AI staff for independent practices', 'Medical and dental'],
    role: 'SVP of Technology',
    standfirst: "AlfredCare’s promise is “Notes done in the room. Claims out the same day.”",
    body: ["This window shows today’s date in Orange County and turns once a night. AlfredCare is built so a visit and its claim share one date and one record. Four AI roles work on that record. FrontDesk runs intake and checks coverage before the patient sits down. Nurse charts between rooms. Provider listens to the visit and writes the note in the clinician’s style, with suggested codes and the reasoning behind them. Biller turns each signed note into a claim and follows it to payment. It plugs into the EHR a practice already runs."],
    deeper: ["Healthcare sets the rules for how this gets built. AlfredCare Dental works beside Open Dental, and on that side every vendor that can touch patient data signs a BAA, only the treating dentist can sign, access is audit-logged, and patient data stays out of logs, links and analytics."],
    // held: the commit history and the Open Dental sync come from the private repos, and the brief holds the perio figure with them
    held: SHOW_HELD ? [
      "Its voice perio charting got 2,524 of 2,530 sites right on the company’s full-mouth test pack.",
      'I made the first commit of the current platform in September 2025. Since then my work has included passkey sign-in, two-factor on by default for every practice, and the two-way sync with Open Dental.',
    ] : held(2),
    links: [
      { href: 'https://alfredcare.ai', text: 'alfredcare.ai' },
      { href: 'https://alfredcare.dental', text: 'alfredcare.dental' },
    ],
    url: 'https://alfredcare.ai',
  }),
  S({
    id: 'franfunnel', chapter: 'III', weight: 'medium', lens: ['marketing', 'ai'], side: 'right', part: 'seconds', callout: 'III · SMALL SECONDS · FRANFUNNEL',
    eyebrow: 'III · Small seconds',
    title: 'FranFunnel',
    spec: ['Consulting engineer', '2025 to now'],
    standfirst: 'In franchise development the first response wins the deal, so FranFunnel texts a prospect within 60 seconds of an inquiry, at 2am or on a holiday.',
    body: ['The small seconds hand finishes a sweep every minute, and this dial flashes when it does. An AI agent built for each stage of the pipeline carries the conversation, a human rep can take over at any point, and everything syncs both ways with FranConnect, GoHighLevel, Salesforce or HubSpot. Each brand keeps its own messaging, workflows and reps, and follow-ups, reminders and re-engagement run without anyone having to remember them. I consult on its engagement engine and the CRM integrations.'],
    links: [{ href: 'https://franfunnel.com', text: 'franfunnel.com' }],
    url: 'https://franfunnel.com',
  }),
  S({
    id: 'wading', chapter: 'III', weight: 'heavy', lens: ['ai', 'marketing'], side: 'right', part: 'reserve', callout: 'III · POWER RESERVE · WADING',
    eyebrow: 'III · Power reserve',
    title: 'Wading',
    spec: ['A Frozen Crow product', 'On the web and iPhone since November 2026'],
    role: 'I built it',
    standfirst: "An AI language tutor. You talk with Wade the otter, and the conversation starts in your language and turns, a few words at a time, into the one you’re learning.",
    body: ["This hand shows how much power the mainspring has left. It falls slowly while the watch runs, it never reaches empty on this page, and it climbs when you wind the crown. Wading’s immersion dial works the same way. On day one about 5% of the conversation is in the new language, always inside a sentence you already understand, and the share rises only as fast as you show you’ve absorbed the words. After time away it eases back and brings the faded words in again. There’s no streak to break."],
    deeper: ["Progress counts only what you produce yourself. The server checks every target-language word the model says you used against what you actually wrote, as whole words, so “casa” can’t verify itself against “castle.” Wade remembers a few facts you tell him, and you can see every one and make him forget it. The free plan is paid for by at most one labeled sponsor card a day, and sponsors receive nothing about learners."],
    instrument: {
      kind: 'wind',
      label: 'Hold to wind',
      note: "Hold the button, or W, and the reserve hand climbs. Let go and it runs down slowly, the way a word fades while you’re away.",
    },
    links: [
      { href: 'https://wading.ai', text: 'wading.ai' },
      { href: 'https://apps.apple.com/us/app/wading/id6792857078', text: 'Wading on the App Store' },
    ],
    url: 'https://wading.ai',
  }),
  S({
    id: 'catch-fishies', chapter: 'III', weight: 'light', lens: [], side: 'left', part: 'sea', callout: 'III · SEA APERTURE · CATCH FISHIES',
    eyebrow: 'III · Sea aperture · A complication',
    title: 'Catch Fishies',
    body: ['A spearfishing arcade game on a hand-written canvas engine, released in August 2026. The whole game is one HTML file you can double-click. The painted sea in this window turns once an hour.'],
    links: [{ href: 'https://catchfishies.com', text: 'Play Catch Fishies' }],
    url: 'https://catchfishies.com',
  }),

  // ---------------------------------------------------------------- IV
  S({
    id: 'underneath', chapter: 'IV', weight: 'opener', side: 'center', level: 2,
    eyebrow: 'IV · Under the bridges',
    title: 'The layer underneath',
    body: ['Turn it back over. These parts store the power, keep the time and hold everything in place. Two of the tools on them come with an MCP server, so an agent can work on this layer too.'],
  }),
  S({
    id: 'api-core', chapter: 'IV', weight: 'medium', lens: ['technology'], side: 'left', part: 'barrel', callout: 'IV · BARREL · API-CORE',
    eyebrow: 'IV · Mainspring barrel',
    title: '@frozencrow/api-core',
    spec: ['Open source, MIT', 'Frozen Crow'],
    standfirst: 'One createApp call gives a new API authentication, role-based access and isolation between organizations.',
    body: ['The mainspring stores the power everything else draws on. api-core is a Feathers 5, Koa and MongoDB core published as packages, so every API built on it starts from the same access control.'],
    code: 'npm create @frozencrow/api',
    held: SHOW_HELD ? ["Wading’s API is built on it."] : held(1),
    links: [
      { href: 'https://api-core.frozencrow.com', text: 'api-core.frozencrow.com' },
      { href: 'https://github.com/Frozen-Crow/api-boilerplate', text: 'Source on GitHub' },
    ],
    url: 'https://api-core.frozencrow.com',
  }),
  S({
    id: 'monogit', chapter: 'IV', weight: 'medium', lens: ['technology', 'ai'], side: 'right', part: 'train', callout: 'IV · GEAR TRAIN · MONOGIT',
    eyebrow: 'IV · Gear train',
    title: 'monogit',
    spec: ['Open source', 'Frozen Crow', 'Version 1.6, August 2026'],
    standfirst: 'One command runs git across every repository in a folder.',
    body: ["Each wheel drives the next in order, and they all keep the same time. monogit gives a team of separate repos the coordination a monorepo would. A change that spans several repos ships with one message and a shared Monogit-Change-Id, pushes follow a dependency graph and can wait for each repo’s CI, and a built-in MCP server lets an agent drive the whole workspace. Voice control runs offline through whisper.cpp, and its compliance pages list every network endpoint it calls, for whoever has to approve a CLI."],
    code: 'npm install -g @frozencrow/monogit',
    links: [{ href: 'https://monogit.com', text: 'monogit.com' }],
    url: 'https://monogit.com',
  }),
  S({
    id: 'local-hud', chapter: 'IV', weight: 'medium', lens: ['technology', 'ai'], side: 'left', part: 'plate', callout: 'IV · MAIN PLATE · LOCAL.HUD',
    eyebrow: 'IV · Main plate',
    title: 'local.hud',
    spec: ['Open source, MIT', 'Frozen Crow', 'December 2026'],
    standfirst: 'Run your dev databases once. local.hud runs MongoDB, PostgreSQL, Redis and about fifty other tools a single time on your machine, shares them with every project, and puts them all on one page.',
    body: ["Every wheel and bridge in a movement mounts on one plate, and local.hud is that plate for a developer’s machine. A project declares the database it needs in Docker Compose and gets its own database and login on the shared server. The database is saved into the project folder when the project stops and comes back on the next start. Its MCP server lets a coding agent see what’s running, start tools and read logs, and it can’t delete data or read admin passwords. I took it from first commit to version 0.3.6 in three days."],
    code: 'npm i -g local.hud && hud',
    links: [{ href: 'https://frozen-crow.github.io/local.hud/', text: 'local.hud' }],
    url: 'https://frozen-crow.github.io/local.hud/',
  }),
  S({
    id: 'restoration-media', chapter: 'IV', weight: 'medium', breath: 'long', lens: ['technology'], side: 'right', part: 'holder', callout: 'IV · HOLDER · RESTORATION MEDIA',
    eyebrow: 'IV · Movement holder',
    title: 'Restoration Media',
    spec: ['Data management and marketing', '2014 to 2019'],
    body: [
      'The holder keeps the movement still while someone works on it. Restoration Media is where I learned to keep large infrastructure steady. I started as a software engineer, became lead DevOps, and carried out a plan that cut our cloud infrastructure costs by nearly 50%.',
      'I also publish K8s Scheduled Scaler. It scales Kubernetes workloads on a clock, so capacity is already standing when a known peak arrives.',
    ],
    links: [{ href: 'https://github.com/West-Coast-Devops/scheduled-scaler', text: 'K8s Scheduled Scaler on GitHub' }],
  }),

  // ---------------------------------------------------------------- V
  S({
    id: 'snackos', chapter: 'V', weight: 'light', breath: 70, lens: [], side: 'right', part: 'loupe', callout: 'V · LOUPE · SNACKOS', label: 'snackOS',
    eyebrow: 'V · Loupe',
    title: 'snackOS: DevOps Manager',
    spec: ['A game', 'August 2026'],
    body: ["A loupe shows you only what’s under the glass. In snackOS you’re the only DevOps engineer at snackstack inc., there’s no network map, and on day five an attacker walks exactly the access you granted. It teaches least privilege and default-deny by making you live with what you approved."],
    links: [{ href: 'https://snackos.dev', text: 'Play snackOS' }],
    url: 'https://snackos.dev',
  }),
  S({
    id: 'chroma', chapter: 'V', weight: 'light', lens: [], side: 'left', part: 'tray', callout: 'V · PARTS TRAY · CHROMA',
    eyebrow: 'V · Parts tray',
    title: 'Chroma',
    spec: ['A browser extension', '2022', 'Made with a design partner'],
    body: ["Blued screws get their color from heat. Chroma builds color palettes from any page you’re looking at, and it has 10k+ installs and a 4.8-star rating."],
    instrument: {
      kind: 'chroma',
      label: 'Try Chroma on this page',
      pressed: 'Chroma is running on this page',
      note: "Some features won’t work on this page.",
    },
    links: [{ href: 'https://chroma.dev', text: 'chroma.dev' }],
    url: 'https://chroma.dev',
  }),
  S({
    id: 'amino', chapter: 'V', weight: 'light', lens: [], side: 'left', part: 'tweezers', callout: 'V · TWEEZERS · AMINO',
    eyebrow: 'V · Tweezers',
    title: 'Amino',
    spec: ['A browser extension', '2016', 'Made with the same partner'],
    body: ['Tweezers are for fine adjustments made by hand. Amino is a live CSS editor for Chrome, and it has 30k+ active installs.'],
    links: [{ href: 'https://aminoeditor.com', text: 'aminoeditor.com' }],
    url: 'https://aminoeditor.com',
  }),

  // ---------------------------------------------------------------- VI
  S({
    id: 'history', chapter: 'VI', weight: 'medium', breath: 'long', side: 'left', part: 'card', callout: 'VI · SERVICE CARD · SINCE 1997', level: 2,
    eyebrow: 'VI · Service record',
    title: 'Since 1997',
    record: MILES,
    stamp: 'In service',
    team: { title: 'How I run a team', text: "I’ve managed teams in full-time jobs and on contract. I’ve reviewed résumés and hired people for projects, and I’ve let people go when I had to. I measure a team by whether each person on it is succeeding." },
    // the 2025 row naming AlfredCare (applied to MILES above when SHOW_HELD is on)
    held: SHOW_HELD ? ['2025 · FranFunnel and AlfredCare · Consulting on FranFunnel, and the current AlfredCare platform.'] : held(1),
  }),
  S({
    id: 'open-source', chapter: 'VI', weight: 'medium', lens: ['technology'], side: 'right', part: 'oiler', callout: 'VI · OILER · OPEN SOURCE',
    eyebrow: 'VI · Oiler',
    title: 'Open source',
    standfirst: 'An oiler is for servicing movements someone else made. When software I depend on breaks, I send the fix upstream.',
    body: ["Fixing someone else’s bug is how you pay rent on the software you use for free."],
    upstream: UPSTREAM,
    published: { title: 'Tools I publish', items: PUBLISHED },
    links: [{ href: 'https://github.com/search?q=author%3Aericuldall+is%3Apr+is%3Amerged&type=pullrequests', text: 'Pull requests on GitHub' }],
  }),

  // ---------------------------------------------------------------- VII
  S({
    id: 'contact', chapter: 'VII', weight: 'medium', breath: 'long', side: 'right', part: 'case', callout: 'VII · CASE RIM · WORK WITH ME', level: 2,
    eyebrow: 'VII · Engraved on the case rim',
    title: 'Work with me',
    body: ['There are two ways in. Bring in Frozen Crow when you want strategy, campaigns and the engineering behind them from one team. Bring me in directly when you already have a platform, or an AI system on its way to production, and need an engineer to build it with you and keep it running.'],
    invite: "Tell me what you’re building and what’s in the way.",
    email: CONTACT.email,
    links: [
      { href: 'https://frozencrow.com', text: 'frozencrow.com' },
      { href: CONTACT.github, text: host(CONTACT.github) },
    ],
  }),

  // ---------------------------------------------------------------- back matter
  S({
    id: 'materials', weight: 'back', side: 'left', level: 2,
    title: 'Materials',
    standfirst: 'The tools under the work above, listed once.',
    groups: MATERIALS,
    // Rust and Swift under Languages, Expo under Mobile, Temporal under Server (applied to MATERIALS when SHOW_HELD is on)
    held: SHOW_HELD ? ['Rust and Swift under Languages, Expo under Mobile, Temporal under Server.'] : held(1),
    links: [{ href: '#top', text: 'Back to the top' }],
  }),
]

// Every part the scene can hit, and the stop it stands for. Tour mode adds ' · click to go there' for a mouse.
export const MV_PART = {
  balance: { stop: 'frozen-crow', tip: 'Balance · Frozen Crow' },
  regulator: { stop: 'optimus', tip: 'Regulator · Optimus' },
  jewels: { stop: 'carrier-crow', tip: 'Jewels · Carrier Crow' },
  cert: { stop: 'results', tip: 'Certificate of performance · Frozen Crow' },
  escapement: { stop: 'agent-vault', tip: 'Escapement · agent-vault' },
  crown: { stop: 'wp-mcp', tip: 'Crown · WP MCP Connector' },
  date: { stop: 'alfredcare', tip: 'Day-date · AlfredCare · today in Orange County' },
  seconds: { stop: 'franfunnel', tip: 'Small seconds · FranFunnel' },
  reserve: { stop: 'wading', tip: 'Power reserve · Wading' },
  sea: { stop: 'catch-fishies', tip: 'Sea aperture · Catch Fishies' },
  dial: { stop: 'on-the-dial', tip: 'Dial · Orange County time' },
  barrel: { stop: 'api-core', tip: 'Mainspring barrel · api-core' },
  train: { stop: 'monogit', tip: 'Gear train · monogit' },
  plate: { stop: 'local-hud', tip: 'Main plate · local.hud' },
  holder: { stop: 'restoration-media', tip: 'Movement holder · Restoration Media' },
  loupe: { stop: 'snackos', tip: 'Loupe · snackOS' },
  tray: { stop: 'chroma', tip: 'Parts tray · Chroma' },
  screws: { stop: 'chroma', tip: 'Blued screws · Chroma' },
  tweezers: { stop: 'amino', tip: 'Tweezers · Amino' },
  card: { stop: 'history', tip: 'Service record · since 1997' },
  oiler: { stop: 'open-source', tip: 'Oiler · open source' },
  case: { stop: 'contact', tip: 'Case rim · work with me' },
}

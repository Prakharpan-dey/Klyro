import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Writes the static surface a crawler sees, into dist/ after vite build.
 *
 * Every route in this app is the same index.html with an empty root, so search
 * engines and link previews get one title for every URL. This emits a
 * real HTML file per route — correct title, description, canonical, social tags
 * and a heading — plus robots.txt and sitemap.xml.
 *
 * It is string templating over the built index.html, not server rendering: the
 * tool components import pdf.js, canvas and WASM, none of which survive being
 * executed in node. The seeded markup is replaced by React on mount, which is
 * why main.tsx must keep using createRoot rather than hydrateRoot.
 */

const here = dirname(fileURLToPath(import.meta.url))
const web = resolve(here, '..')
const dist = join(web, 'dist')

const SITE = 'https://klyro.zeusdotdev.app'
const OG_IMAGE = `${SITE}/og.png`
const OG_IMAGE_ALT =
  'Klyro: your files never leave this tab. Counters reading zero off-origin requests and zero file bytes sent.'

const unescape = (v) => v?.replace(/\\(['"\\])/g, '$1')
/** Reads `key: '...'` or `key: "..."` out of TypeScript source, value allowed on the next line. */
const literal = (src, key) => {
  const found = src.match(new RegExp(`\\b${key}:\\s*(['"])((?:(?!\\1)[^\\\\]|\\\\.)*)\\1`))
  return unescape(found?.[2])
}

/** Reads the string literals out of a tool's meta.ts and seo.ts without importing TypeScript. */
function readMeta(dir, slug) {
  const meta = readFileSync(join(dir, 'meta.ts'), 'utf8')
  let seo = ''
  try {
    seo = readFileSync(join(dir, 'seo.ts'), 'utf8')
  } catch {
    // a tool without search copy still gets a page, with the plain fallback
  }
  const alsoIn = meta.match(/alsoIn:\s*\[([^\]]*)\]/)?.[1].match(/'(\w+)'/g) ?? []
  return {
    slug,
    title: literal(meta, 'title'),
    summary: literal(meta, 'summary'),
    category: literal(meta, 'category'),
    alsoIn: alsoIn.map((q) => q.slice(1, -1)),
    seoTitle: literal(seo, 'title'),
    description: literal(seo, 'description'),
    about: literal(seo, 'about'),
  }
}

/** The section list, read from the app's own so the two never disagree. */
function readSections() {
  const src = readFileSync(join(web, 'src/tools/sections.ts'), 'utf8')
  const list = src.slice(src.indexOf('SECTION_INFO: SectionInfo[] = ['))
  const out = []
  const re = /id: '(\w+)',\s*label: '([^']*)',\s*term: '([^']*)',\s*blurb:\s*'((?:[^'\\]|\\.)*)'/g
  for (const m of list.matchAll(re)) {
    out.push({ id: m[1], label: unescape(m[2]), term: unescape(m[3]), blurb: unescape(m[4]) })
  }
  return out
}

const foldersIn = (dir) =>
  readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => ({ name: e.name, path: join(dir, e.name) }))

// tools/<section>/<slug>/; _shared holds parts several tools of a section use
const tools = foldersIn(join(web, 'src/tools'))
  .flatMap((section) => foldersIn(section.path))
  .filter((tool) => !tool.name.startsWith('_'))
  .map((tool) => readMeta(tool.path, tool.name))
  .sort((a, b) => a.slug.localeCompare(b.slug))

const escape = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

/** Swaps the head of the built index.html for this route's own. */
function render(template, { title, description, path, heading, body, jsonLd, links = [] }) {
  // the trailing slash matters: this has to match the sitemap entry exactly,
  // or Search Console reports the canonical as pointing somewhere else
  const url = `${SITE}${path}`
  const head = [
    `<title>${escape(title)}</title>`,
    `<meta name="description" content="${escape(description)}" />`,
    `<link rel="canonical" href="${url}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="Klyro" />`,
    `<meta property="og:title" content="${escape(title)}" />`,
    `<meta property="og:description" content="${escape(description)}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${OG_IMAGE}" />`,
    // declared so a crawler can pick the large card without fetching the file
    // first; several of them default to a small thumbnail otherwise
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:type" content="image/png" />`,
    `<meta property="og:image:alt" content="${escape(OG_IMAGE_ALT)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escape(title)}" />`,
    `<meta name="twitter:description" content="${escape(description)}" />`,
    `<meta name="twitter:image" content="${OG_IMAGE}" />`,
    jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>` : '',
  ]
    .filter(Boolean)
    .join('\n    ')

  let html = template
    // drop the template's own head tags; this route supplies its own
    .replace(/\s*<title>[\s\S]*?<\/title>/, '')
    .replace(/\s*<meta\s+name="description"[\s\S]*?\/>/, '')
    .replace(/\s*<meta\s+property="og:[\s\S]*?\/>/g, '')
    .replace(/\s*<meta\s+name="twitter:[\s\S]*?\/>/g, '')
    .replace(/\s*<link\s+rel="canonical"[\s\S]*?\/>/g, '')
    .replace('</head>', `  ${head}\n  </head>`)

  // Seeded so a crawler that never runs the bundle still reads something.
  // Off-screen rather than visible: the browser paints this the moment the HTML
  // arrives and React only replaces it once the bundle has parsed, which showed
  // up as a flash of the wrong page on every cold load. Positioned away rather
  // than display:none, which search engines discount.
  const seed =
    `<div style="position:absolute;left:-9999px;top:0;width:1px;height:1px;overflow:hidden">` +
    `<h1>${escape(heading)}</h1><p>${escape(body)}</p>` +
    (links.length
      ? `<ul>${links.map((l) => `<li><a href="${l.href}">${escape(l.text)}</a></li>`).join('')}</ul>`
      : '') +
    `</div>`
  html = html.replace('<div id="root"></div>', `<div id="root">${seed}</div>`)
  return html
}

const template = readFileSync(join(dist, 'index.html'), 'utf8')

// a section is listed only once it has a tool, matching the app's registry
const sections = readSections()
  .map((s) => ({
    ...s,
    tools: tools.filter((t) => t.category === s.id || t.alsoIn.includes(s.id)),
  }))
  .filter((s) => s.tools.length > 0)

/*
 * Routes are written as <path>.html, not <path>/index.html.
 * Amplify rejects a rewrite whose target puts a wildcard before a slash
 * ("/tools/<*>/index.html"), so the one rule that covers every tool has to
 * end in an extension. See amplify-rules.json.
 */
const write = (path, html) => {
  const file = path === '/' ? join(dist, 'index.html') : join(dist, `${path}.html`)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, html)
}

const SITE_DESCRIPTION =
  'Free PDF, image, video and audio tools that run entirely in your browser. No upload, no account, and a live counter proving nothing left the tab.'

write(
  '/',
  render(template, {
    title: 'Klyro — file tools that never upload your files',
    description: SITE_DESCRIPTION,
    path: '/',
    heading: 'Your files never leave this tab.',
    body: SITE_DESCRIPTION,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Klyro',
      description: SITE_DESCRIPTION,
      applicationCategory: 'UtilitiesApplication',
      operatingSystem: 'Any',
      url: SITE,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    },
  }),
)

write(
  '/console',
  render(template, {
    title: 'All Tools — free PDF, image, video and audio tools | Klyro',
    description:
      'Every Klyro tool in one place: PDFs, images, video, audio, data, code and files, all handled in your browser. Nothing is uploaded, nothing is sent.',
    path: '/console',
    heading: 'All tools',
    body: `${tools.length} tools in one place. Each one runs in your browser, and nothing you give it is sent anywhere.`,
    links: sections.map((s) => ({ href: `/tools/section/${s.id}`, text: s.term })),
  }),
)

write(
  '/privacy',
  render(template, {
    title: 'How Klyro keeps your files private | Klyro',
    description:
      'Exactly what leaves your machine and what never does. No upload endpoint, a Content-Security-Policy that enforces it, and a counter you can watch.',
    path: '/privacy',
    heading: 'What leaves your machine',
    body: 'Short answer: your files do not. Here is exactly how that works.',
  }),
)

// A tool page needs the list of tool code before it can ask for its own, and
// would otherwise only find that out once the app is running.
const loaders = readdirSync(join(dist, 'assets')).find((f) => /^loaders-.*\.js$/.test(f))
if (!loaders)
  throw new Error('seo: no loaders chunk in dist/assets, so tool pages would load slowly')
const toolTemplate = template.replace(
  '</head>',
  `  <link rel="modulepreload" crossorigin href="/assets/${loaders}">\n  </head>`,
)

for (const tool of tools) {
  const path = `/tools/${tool.slug}`
  write(
    path,
    render(toolTemplate, {
      title: tool.seoTitle ?? `${tool.title} — Klyro`,
      description: tool.description ?? `${tool.summary} Runs entirely in your browser.`,
      path,
      heading: tool.seoTitle?.replace(/\s*\|\s*Klyro$/, '').split(' — ')[0] ?? tool.title,
      body: tool.about ?? tool.summary,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Klyro', item: SITE },
          { '@type': 'ListItem', position: 2, name: 'Tools', item: `${SITE}/console` },
          { '@type': 'ListItem', position: 3, name: tool.title, item: `${SITE}${path}` },
        ],
      },
    }),
  )
}

for (const section of sections) {
  const path = `/tools/section/${section.id}`
  const n = section.tools.length
  // same wording as sectionSeo() in src/lib/seo.ts; the test there holds it to length
  write(
    path,
    render(template, {
      title: `${section.term} — free, in your browser | Klyro`,
      description: `${section.blurb} ${n} free ${n === 1 ? 'tool' : 'tools'} that run in this tab: nothing is uploaded, no account, no watermark.`,
      path,
      heading: section.term,
      body: section.blurb,
      links: section.tools.map((t) => ({ href: `/tools/${t.slug}`, text: t.title })),
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Klyro', item: SITE },
          { '@type': 'ListItem', position: 2, name: 'Tools', item: `${SITE}/console` },
          { '@type': 'ListItem', position: 3, name: section.term, item: `${SITE}${path}` },
        ],
      },
    }),
  )
}

const routes = [
  '/',
  '/console',
  '/privacy',
  ...sections.map((s) => `/tools/section/${s.id}`),
  ...tools.map((t) => `/tools/${t.slug}`),
]
const today = new Date().toISOString().slice(0, 10)

writeFileSync(
  join(dist, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${routes
    .map(
      (r) =>
        `  <url>\n    <loc>${SITE}${r === '/' ? '/' : r}</loc>\n    <lastmod>${today}</lastmod>\n    <priority>${r === '/' ? '1.0' : r.startsWith('/tools/') ? '0.8' : '0.6'}</priority>\n  </url>`,
    )
    .join('\n')}\n</urlset>\n`,
)

writeFileSync(join(dist, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`)

console.log(`seo: ${routes.length} routes, sitemap and robots.txt written to dist/`)

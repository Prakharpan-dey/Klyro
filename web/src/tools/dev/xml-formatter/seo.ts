import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'XML formatter, validator and minifier, free | Klyro',
  description:
    'Indent XML, check that it is well formed, or minify it. Mistakes are shown with line and column. Works for SVG, RSS, sitemaps and SOAP messages.',
  about:
    'For a feed, a sitemap, an SVG or a reply from an old web service that came as one long line. Before anything is changed the whole file is checked, and a tag that is never closed or an & that should be &amp; is shown with its place. Text inside tags keeps its exact spaces, since in XML those can mean something. Nothing outside the file is ever fetched.',
}

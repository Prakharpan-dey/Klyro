import type { ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'xml-formatter',
  code: 'DEV-10',
  title: 'Format XML',
  summary: 'Tidy, check or minify XML.',
  category: 'dev',
  group: 'Format',
  words:
    'xml beautifier beautify validator validate minify xml checker pretty print svg rss sitemap',
  accept: [
    '.xml',
    '.svg',
    '.xsd',
    '.xsl',
    '.xslt',
    '.rss',
    '.atom',
    '.kml',
    '.gpx',
    '.plist',
    '.wsdl',
    'application/xml',
    'text/xml',
    'image/svg+xml',
    'text/plain',
  ],
  multiple: true,
}

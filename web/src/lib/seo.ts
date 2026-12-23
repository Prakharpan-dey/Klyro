import type { Section } from '@/tools/registry'
import type { ToolMeta, ToolSeo } from '@/tools/types'

/** Where the canonical copy of this site lives. Used for canonical and og:url. */
export const SITE_URL = 'https://klyro.zeusdotdev.app'

export const SITE_NAME = 'Klyro'
export const SITE_TITLE = 'Klyro — file tools that never upload your files'
export const SITE_DESCRIPTION =
  'Free PDF, image, video and audio tools that run entirely in your browser. No upload, no account, and a live counter proving nothing left the tab.'

export interface PageSeo {
  title: string
  description: string
  /** path with a leading slash, e.g. /tools/pdf-merge */
  path: string
}

/**
 * A tool's page metadata, falling back to something serviceable while its
 * seo.ts is still loading. The fallback is deliberately plain: a wrong guess
 * at a head term is worse than no guess.
 */
export function toolSeo(meta: ToolMeta, seo?: ToolSeo): PageSeo {
  return {
    title: seo?.title ?? `${meta.title} — ${SITE_NAME}`,
    description: seo?.description ?? `${meta.summary} Runs entirely in your browser.`,
    path: `/tools/${meta.slug}`,
  }
}

/** A section page: every tool of one kind, e.g. all the audio tools. */
export function sectionSeo(section: Pick<Section, 'id' | 'term' | 'blurb' | 'tools'>): PageSeo {
  const n = section.tools.length
  return {
    title: `${section.term} — free, in your browser | ${SITE_NAME}`,
    description: `${section.blurb} ${n} free ${n === 1 ? 'tool' : 'tools'} that run in this tab: nothing is uploaded, no account, no watermark.`,
    path: `/tools/section/${section.id}`,
  }
}

export const PAGE_SEO: Record<string, PageSeo> = {
  '/': { title: SITE_TITLE, description: SITE_DESCRIPTION, path: '/' },
  '/console': {
    title: 'All Tools — free PDF, image, video and audio tools | Klyro',
    description:
      'Every Klyro tool in one place: PDFs, images, video, audio, data, code and files, all handled in your browser. Nothing is uploaded, nothing is sent.',
    path: '/console',
  },
  '/privacy': {
    title: 'How Klyro keeps your files private | Klyro',
    description:
      'Exactly what leaves your machine and what never does. No upload endpoint, a Content-Security-Policy that enforces it, and a counter you can watch.',
    path: '/privacy',
  },
}

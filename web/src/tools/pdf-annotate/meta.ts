import { PDF_ACCEPT, type ToolMeta } from '../types'

export const meta: ToolMeta = {
  slug: 'pdf-annotate',
  code: 'PDF-50',
  title: 'Highlight & Note',
  summary: 'Mark up a document without changing it.',
  category: 'pdf',
  group: 'Stamps',
  accept: PDF_ACCEPT,
  multiple: false,
}

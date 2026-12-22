import { ODS_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'ods-to-pdf',
  code: 'PDF-53',
  title: 'ODS → PDF',
  summary: 'Print a LibreOffice sheet as a clean table.',
  category: 'pdf',
  group: 'Convert',
  accept: ODS_ACCEPT,
  multiple: true,
}

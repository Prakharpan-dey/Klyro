import { XLSX_ACCEPT, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'excel-to-csv',
  code: 'DAT-04',
  title: 'Excel → CSV',
  summary: 'Save every sheet as a plain CSV file.',
  category: 'data',
  group: 'Convert',
  words: 'xlsx convert spreadsheet',
  accept: XLSX_ACCEPT,
  multiple: true,
}

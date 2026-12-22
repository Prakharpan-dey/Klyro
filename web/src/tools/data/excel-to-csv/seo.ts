import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'Excel to CSV converter: every sheet, no upload | Klyro',
  description:
    'Save each sheet of an .xlsx workbook as CSV, or just the one you need. Dates come out as real dates, and the workbook never leaves your browser.',
  about:
    'Excel saves only the sheet in front of you as CSV, one at a time. This writes all of them at once, or just the one you pick after a look at its rows. Dates are written year first, as 2026-12-22, so they sort properly and read the same in every country. Formulas are replaced by the results stored in the file.',
}

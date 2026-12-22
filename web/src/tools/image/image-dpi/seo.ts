import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'Change Image DPI to 300: JPEG & PNG, lossless | Klyro',
  description:
    'Set JPEG and PNG files to 300, 600 or any DPI for print forms and publishers. Only the resolution tag changes, so the picture is not re-compressed at all.',
  about:
    'For the print shop, visa form or publisher that insists on 300 DPI. DPI only tells a printer how large to print the pixels; screens ignore it, and it adds no detail. Here only the density field is rewritten, the JFIF header in a JPEG and the pHYs chunk in a PNG, so every pixel stays exactly as it was and nothing is re-compressed. Check the current figure first, then set a preset or your own.',
}

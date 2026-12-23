import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'Base64 encode and decode, text or files | Klyro',
  description:
    'Turn text or any file into Base64, or decode Base64 back into text or a file. Handles the URL-safe form and data: links, and nothing is uploaded.',
  about:
    'For putting a small file inside JSON, CSS or an email, or for reading a Base64 string from a log or an API. Decoding works out by itself whether the result is text or a picture, a PDF or another file, and gives it back as one. The URL-safe alphabet, missing padding and line breaks are all understood. Base64 hides nothing: anyone can decode it.',
}

import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: 'YAML to JSON and JSON to YAML converter | Klyro',
  description:
    'Convert YAML to JSON or JSON to YAML in your browser. Anchors, merge keys and several documents are handled, and config secrets are never uploaded.',
  about:
    'Config files often hold passwords and keys, which is a good reason not to paste them into a website that sends them off. This converts them in your own tab, either way. Anchors and merge keys are filled in, several documents in one file become a list, and mistakes are shown with their line. Comments are left out going to JSON, which has no place for them.',
}

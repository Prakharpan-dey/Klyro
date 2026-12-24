/**
 * The top-level sections of the toolkit. Each one gets a fold in the rail, a
 * chip on the directory and a page of its own; a section with no tools yet is
 * simply not shown anywhere.
 */
export type ToolCategory =
  | 'pdf'
  | 'image'
  | 'video'
  | 'audio'
  | 'files'
  | 'data'
  | 'dev'
  | 'text'
  | 'design'
  | 'calc'
  | 'business'
  | 'social'

/** Heading inside a section; tools within a group share a workflow. */
export type ToolGroup = string

/**
 * What a search engine and a link preview see.
 *
 * Deliberately separate from `title` and `summary`: the rail needs "Merge"
 * under a PDF heading, a search result needs "Merge PDF". Same tool, different
 * readers, and collapsing them makes one of the two worse.
 */
export interface ToolSeo {
  /** page title, under 60 characters, head term first */
  title: string
  /** meta description, 150-160 characters, carrying the long-tail phrasing */
  description: string
  /** ~60 words: when you would reach for this, and what runs locally */
  about: string
}

export interface ToolMeta {
  slug: string
  /** short index code shown in the console, e.g. IMG-01 */
  code: string
  title: string
  summary: string
  category: ToolCategory
  group: ToolGroup
  /** other words people search for it by, when the title and summary lack them */
  words?: string
  /** also list the tool in these sections, without moving its page */
  alsoIn?: ToolCategory[]
  /** 'none' for tools that start from typed text, a recording or nothing at all */
  input?: 'files' | 'none'
  /** mime types, `image/*` style wildcards allowed; empty when input is 'none' */
  accept: string[]
  multiple: boolean
}

export const PDF_ACCEPT = ['application/pdf']
/** For tools that work on bytes, not formats: hashing, zipping, encrypting. */
export const ANY_ACCEPT = ['*/*']
/** Any text at all; systems rarely have a type for the ones spelled out. */
export const TEXT_ACCEPT = [
  'text/*',
  'application/json',
  'application/xml',
  ...['.txt', '.log', '.md', '.sql', '.xml', '.yaml', '.yml', '.json', '.csv', '.html', '.css'],
  ...['.js', '.ts', '.jsx', '.tsx', '.py', '.sh', '.env', '.ini', '.conf'],
]
export const VIDEO_ACCEPT = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-matroska',
  'video/x-m4v',
]
/** Sound files mediabunny can read; mp3 included, so an MP3 can be trimmed or re-rated. */
export const AUDIO_ACCEPT = [
  'audio/mpeg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/ogg',
  'audio/opus',
  'audio/webm',
  'audio/flac',
  'audio/x-flac',
]
export const SHEET_ACCEPT = [
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/csv',
]
// Windows labels .csv as application/vnd.ms-excel whenever Excel is installed;
// the reader sniffs the bytes, so taking that label in is safe
export const CSV_ACCEPT = ['text/csv', 'application/vnd.ms-excel']
/** Tables as text, whatever separates the cells; exports often come as .txt. */
// .tsv is spelled out for the file picker: Windows often has no type for it
export const TABLE_ACCEPT = [...CSV_ACCEPT, 'text/tab-separated-values', '.tsv', 'text/plain']
/** JSON Lines has no type any system knows, so its extensions are spelled out. */
export const JSON_ACCEPT = ['application/json', '.jsonl', '.ndjson', 'text/plain']
/** Either way of the YAML converter; systems rarely have a type for .yaml. */
export const YAML_JSON_ACCEPT = ['.yaml', '.yml', 'application/yaml', ...JSON_ACCEPT]
/** Rows, whether they come as a table or as records. */
export const ROWS_ACCEPT = [...TABLE_ACCEPT, ...JSON_ACCEPT]
export const XLSX_ACCEPT = ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']
export const DOCX_ACCEPT = [
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]
export const PPTX_ACCEPT = [
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]
export const ODT_ACCEPT = ['application/vnd.oasis.opendocument.text']
export const ODS_ACCEPT = ['application/vnd.oasis.opendocument.spreadsheet']
export const EPUB_ACCEPT = ['application/epub+zip']
export const ZIP_ACCEPT = ['application/zip', 'application/x-zip-compressed']
export const HTML_ACCEPT = ['text/html', 'application/xhtml+xml']
export const MARKDOWN_ACCEPT = ['text/markdown', 'text/plain']
export const RTF_ACCEPT = ['application/rtf', 'text/rtf']
// kept apart from IMAGE_ACCEPT: the image workers cannot decode SVG
export const SVG_ACCEPT = ['image/svg+xml']
export const IMAGE_ACCEPT = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/bmp',
  'image/avif',
  'image/gif',
  // iPhone photos; decoded in ops/image/heic.ts where the browser cannot
  'image/heic',
  'image/heif',
]

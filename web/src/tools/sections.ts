import type { ToolCategory, ToolGroup } from './types'

export interface SectionInfo {
  id: ToolCategory
  label: string
  /** one line for the section's own page */
  blurb: string
  /** head term for the section page's title, e.g. "PDF tools" */
  term: string
  /** headings in the order they read best; any group not named here follows */
  groupOrder?: ToolGroup[]
}

/** Every section the toolkit can have, in the order it shows them. */
export const SECTION_INFO: SectionInfo[] = [
  {
    id: 'pdf',
    label: 'PDF',
    term: 'PDF tools',
    blurb: 'Merge, split, compress, convert, sign and edit PDFs.',
    groupOrder: ['Pages', 'Stamps', 'Optimise', 'Convert', 'Inspect', 'Secure'],
  },
  {
    id: 'image',
    label: 'Image',
    term: 'Image tools',
    blurb: 'Edit, adjust, combine, convert and compress photos.',
    groupOrder: ['Optimise', 'Edit', 'Adjust', 'Combine', 'Animate', 'Make'],
  },
  {
    id: 'video',
    label: 'Video',
    term: 'Video tools',
    blurb: 'Trim, compress, convert and record clips.',
  },
  {
    id: 'audio',
    label: 'Audio',
    term: 'Audio tools',
    blurb: 'Convert, cut, join, record and make sound.',
  },
  {
    id: 'files',
    label: 'Files',
    term: 'File tools',
    blurb: 'Zip, compare, rename, encrypt and split any file.',
  },
  {
    id: 'data',
    label: 'Data',
    term: 'Data tools',
    blurb: 'Convert, view and clean CSV, JSON and friends.',
    groupOrder: ['Convert', 'CSV', 'JSON', 'Make'],
  },
  {
    id: 'dev',
    label: 'Developer',
    term: 'Developer tools',
    blurb: 'Encode, format, test and generate, without sending anything.',
    groupOrder: ['Encode', 'Format', 'Test', 'Web', 'Make', 'System'],
  },
  {
    id: 'text',
    label: 'Text',
    term: 'Text tools',
    blurb: 'Count, clean, sort and reshape text.',
    groupOrder: ['Count', 'Change', 'Lines', 'Find', 'Markdown', 'Make'],
  },
  {
    id: 'design',
    label: 'Design',
    term: 'Design tools',
    blurb: 'Colours, CSS, fonts, SVG and barcodes, for screens and for print.',
    groupOrder: ['Colour', 'CSS', 'Files', 'Make'],
  },
  {
    id: 'calc',
    label: 'Calculators',
    term: 'Calculators',
    blurb: 'Quick sums for money, time, units and health.',
  },
  {
    id: 'business',
    label: 'Business',
    term: 'Business tools',
    blurb: 'Invoices, quotes and office paperwork.',
  },
  {
    id: 'social',
    label: 'Social',
    term: 'Social media tools',
    blurb: 'Captions, sizes and helpers for posting.',
  },
]

import { readText } from '../data/source'
import { count, lineCount, stem, type Made } from '../dev/made'
import { fileJobs } from '../textJobs'
import { analyzeText, type AnalyzeOptions } from './count/analyze'
import { countText } from './count/count'
import { changeCase, type CaseOptions } from './change/case'
import { cleanText, type CleanTextOptions } from './change/clean'
import { replacedFacts, replaceText, type ReplaceOptions } from './change/replace'
import { slugLines, type SlugOptions } from './change/slug'
import { wrapText, type WrapOptions } from './change/wrap'
import { extractText, type ExtractOptions } from './find/extract'
import { redactText, type RedactOptions, type Redaction } from './find/redact'
import { htmlToBlocks } from './html/toBlocks'
import { htmlToText, type HtmlTextOptions } from './html/toText'
import { mixedNote, readLines, sameEnding, writeLines } from './lineText'
import { compareLists, type CompareListsOptions } from './lines/compare'
import { dedupeLines, type DedupeLinesOptions } from './lines/dedupe'
import { joinLines, splitItems, type JoinOptions } from './lines/join'
import { numberLines, type NumberOptions } from './lines/number'
import { sortLines, type SortOptions } from './lines/sort'
import { formatMarkdown, type MarkdownStyle } from './markdown/format'
import { markdownTable, type MarkdownTableOptions } from './markdown/table'
import { tableOfContents, type TocOptions } from './markdown/toc'
import { markdownToHtml, runs, type MarkdownHtmlOptions } from './markdown/toHtml'
import { writeBlocks, type WriteOptions } from './markdown/write'

/**
 * The text tools' work, by name. It runs in text.worker.ts, so a large file or
 * a runaway pattern never holds up the page.
 */

interface Input<O> {
  file: File
  options: O
}

const letters = (text: string) => {
  let n = 0
  for (const _ of text) n++
  return count(n, 'character')
}

const SAME = 'Nothing had to change.'

/** Text in, text out: each of these can be previewed and then saved. */
export const textJobs = {
  async case({ file, options }: Input<CaseOptions>): Promise<Made> {
    const { text, note } = await readText(file)
    const made = changeCase(text, options)
    return {
      text: made,
      ending: sameEnding(file, `-${options.style}`),
      notes: [note ?? '', made === text ? SAME : ''],
      facts: lineCount(made),
    }
  },

  async replace({ file, options }: Input<ReplaceOptions>): Promise<Made> {
    const { text, note } = await readText(file)
    const made = replaceText(text, options)
    const unused = options.pairs.filter(({ find }, i) => find && !made.each[i])
    const some = options.pairs.filter(({ find }) => find).length > 1
    return {
      text: made.text,
      ending: sameEnding(file, '-replaced'),
      notes: [
        note ?? '',
        made.total ? '' : 'None of it was found, so nothing changes.',
        some && made.total && unused.length
          ? `Not found: ${unused
              .map(({ find }) => find)
              .slice(0, 5)
              .join(', ')}${unused.length > 5 ? '…' : ''}`
          : '',
      ],
      facts: replacedFacts(made),
      table: made.table,
    }
  },

  async clean({ file, options }: Input<CleanTextOptions>): Promise<Made> {
    const { text, note } = await readText(file)
    const made = cleanText(text, options)
    return {
      text: made.text,
      ending: sameEnding(file, '-clean'),
      notes: [note ?? '', ...made.notes],
      facts: lineCount(made.text),
    }
  },

  async slug({ file, options }: Input<SlugOptions>): Promise<Made> {
    const { text, note } = await readText(file)
    const { text: made, made: n, empty, repeated } = slugLines(text, options)
    return {
      text: made,
      ending: '-slugs.txt',
      notes: [
        note ?? '',
        repeated ? `${count(repeated, 'repeat')} got a number, so that no two are alike.` : '',
        empty
          ? `${count(empty, 'line')} had no letters or digits an address could use, and stayed empty.`
          : '',
      ],
      facts: `${count(n, 'address').replace('addresss', 'addresses')}`,
    }
  },

  async wrap({ file, options }: Input<WrapOptions>): Promise<Made> {
    const { text, note } = await readText(file)
    const made = wrapText(text, options, file.name)
    return {
      text: made,
      ending: sameEnding(file, options.mode === 'join' ? '-joined' : '-wrapped'),
      notes: [note ?? '', mixedNote(readLines(text)), made === text ? SAME : ''],
      facts: lineCount(made),
    }
  },

  async sort({ file, options }: Input<SortOptions & { skipBlank: boolean }>): Promise<Made> {
    const { text, note } = await readText(file)
    const read = readLines(text)
    const given = options.skipBlank ? read.lines.filter((line) => line.trim()) : read.lines
    const { lines, without } = sortLines(given, options)
    const what = options.by === 'date' ? 'date' : 'number'
    return {
      text: writeLines(lines, read),
      ending: sameEnding(file, '-sorted'),
      notes: [
        note ?? '',
        mixedNote(read),
        without
          ? `${count(without, 'line')} with no ${what} in ${without === 1 ? 'it' : 'them'} went to the end.`
          : '',
      ],
      facts: count(lines.length, 'line'),
    }
  },

  async dedupe({ file, options }: Input<DedupeLinesOptions>): Promise<Made> {
    const { text, note } = await readText(file)
    const read = readLines(text)
    const { lines, removed, repeated } = dedupeLines(read.lines, options)
    const what =
      options.show === 'once'
        ? removed
          ? `${count(removed, 'line')} removed; ${count(repeated, 'line')} had been there more than once.`
          : 'No line was there twice.'
        : `${count(lines.length, 'line')} left of ${read.lines.length.toLocaleString('en')}.`
    return {
      text: writeLines(lines, read),
      ending: sameEnding(file, '-unique'),
      notes: [note ?? '', mixedNote(read), what],
      facts: count(lines.length, 'line'),
    }
  },

  async number({ file, options }: Input<NumberOptions>): Promise<Made> {
    const { text, note } = await readText(file)
    const read = readLines(text)
    const lines = numberLines(read.lines, options)
    const made = writeLines(lines, read)
    return {
      text: made,
      ending: sameEnding(file, options.back ? '-plain' : '-numbered'),
      notes: [note ?? '', mixedNote(read), made === text ? SAME : ''],
      facts: count(lines.length, 'line'),
    }
  },

  async join({ file, options }: Input<JoinOptions>): Promise<Made> {
    const { text, note } = await readText(file)
    if (options.back) {
      const items = splitItems(text, options)
      return {
        text: items.length ? `${items.join('\n')}\n` : '',
        ending: '-lines.txt',
        notes: [note ?? ''],
        facts: count(items.length, 'line'),
      }
    }
    const { lines } = readLines(text)
    const n = options.tidy ? lines.filter((line) => line.trim()).length : lines.length
    return {
      text: joinLines(lines, options),
      ending: '-joined.txt',
      notes: [note ?? ''],
      facts: count(n, 'item'),
    }
  },

  async extract({ file, options }: Input<ExtractOptions>): Promise<Made> {
    const { text, note } = await readText(file)
    const made = extractText(text, options)
    return {
      text: made.text,
      ending: options.table ? '-found.csv' : '-found.txt',
      type: options.table ? 'text/csv' : 'text/plain',
      notes: [note ?? '', made.found ? '' : 'None of these were found in it.'],
      facts: `${made.found.toLocaleString('en')} found`,
      table: made.counts,
    }
  },

  async redact({ file, options }: Input<RedactOptions>): Promise<Made> {
    const { text, note } = await readText(file)
    const {
      finds,
      replaced,
      notes,
      text: made,
      stem: name,
    } = redactText(text, options, {
      stem: stem(file.name),
      id: `${file.name} ${file.size} ${file.lastModified}`,
    })
    return {
      text: made,
      stem: name,
      ending: sameEnding(file, '-redacted'),
      notes: [note ?? '', ...notes],
      facts: `${count(replaced, 'place')} redacted`,
      table: {
        label: 'What was found',
        names: ['Kind', 'Found', 'Times', 'Becomes', 'Key', 'Kept'],
        rows: finds.map((each: Redaction) => [
          each.kind,
          each.text,
          String(each.times),
          each.becomes,
          each.key,
          each.kept ? 'yes' : '',
        ]),
        total: finds.length,
      },
    }
  },

  async htmlText({ file, options }: Input<HtmlTextOptions>): Promise<Made> {
    const { text, note } = await readText(file)
    const made = htmlToText(text, options)
    return {
      text: made,
      ending: '.txt',
      notes: [note ?? '', made ? '' : 'There are no words in it that a page would show.'],
      facts: count(countText(made).words, 'word'),
    }
  },

  async markdownHtml({ file, options }: Input<MarkdownHtmlOptions>): Promise<Made> {
    const { text, note } = await readText(file)
    const made = markdownToHtml(text, options, stem(file.name))
    return {
      text: made.text,
      ending: '.html',
      type: 'text/html',
      notes: [note ?? '', ...made.notes],
      facts: letters(made.text),
    }
  },

  async htmlMarkdown({
    file,
    options,
  }: Input<WriteOptions & { pictures: boolean }>): Promise<Made> {
    const { text, note } = await readText(file)
    const made = writeBlocks(htmlToBlocks(text, options), options)
    const plain = !/<[a-z!/]/i.test(text)
    return {
      text: made ? `${made}\n` : '',
      ending: '.md',
      type: 'text/markdown',
      notes: [
        note ?? '',
        plain ? 'There are no HTML tags in it, so it was read as plain words.' : '',
        !plain && !made ? 'There is nothing in it that a page would show.' : '',
        runs(text) ? 'The scripts in it are left out.' : '',
      ],
      facts: lineCount(made),
    }
  },

  async markdownTable({ file, options }: Input<MarkdownTableOptions>): Promise<Made> {
    const { text, note } = await readText(file)
    const made = markdownTable(text, options)
    return {
      text: made.text,
      ending: made.from === 'markdown' ? sameEnding(file, '-tidy') : '.md',
      type: 'text/markdown',
      notes: [note ?? '', ...made.notes],
      facts: `${count(made.rows, 'row')} · ${count(made.columns, 'column')}`,
    }
  },

  async toc({ file, options }: Input<TocOptions>): Promise<Made> {
    const { text, note } = await readText(file)
    const made = tableOfContents(text, options)
    return {
      text: made.text,
      ending: options.place ? sameEnding(file, '-contents') : '-contents.md',
      type: 'text/markdown',
      notes: [note ?? '', ...made.notes],
      facts: count(made.headings, 'heading'),
    }
  },

  async markdownFormat({ file, options }: Input<MarkdownStyle>): Promise<Made> {
    const { text, note } = await readText(file)
    const made = await formatMarkdown(text, options)
    return {
      text: made,
      ending: sameEnding(file, '-tidy').replace(/\.txt$/, '.md'),
      type: 'text/markdown',
      notes: [note ?? '', made === text ? 'It was tidy already; nothing changed.' : ''],
      facts: lineCount(made),
    }
  },
} satisfies Record<string, (input: never) => Promise<Made>>

export type TextJobs = typeof textJobs
export type TextJob = keyof TextJobs
export type TextOptions<N extends TextJob> = Parameters<TextJobs[N]>[0]['options']

export const jobs = {
  ...fileJobs(textJobs),

  async count(input: { text: string }) {
    return countText(input.text)
  },

  async analyze(input: { text: string; options: AnalyzeOptions }) {
    return analyzeText(input.text, input.options)
  },

  async compare(input: { first: string; second: string; options: CompareListsOptions }) {
    return compareLists(input.first, input.second, input.options)
  },
} satisfies Record<string, (input: never) => Promise<unknown>>

export type TextWork = typeof jobs
export type TextWorkName = keyof TextWork
export type TextInput<N extends TextWorkName> = Parameters<TextWork[N]>[0]
export type TextResult<N extends TextWorkName> = Awaited<ReturnType<TextWork[N]>>

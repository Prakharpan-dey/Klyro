import { readText } from '../data/source'
import { baseName } from '../names'
import type { OutputFile } from '../types'
import { optimizeSvg, svgFacts, type SvgFacts, type SvgOptions } from './files/svg'

/** The design tools' heavier work, by name. It runs in design.worker.ts. */
export const jobs = {
  async svg({ file, options }: { file: File; options: SvgOptions }): Promise<{
    file: File
    before: string
    after: string
    /** the result at its old size, for comparing the two */
    drawn: string
    removed: string[]
    notes: string[]
    facts: SvgFacts
  }> {
    const { text } = await readText(file)
    const made = optimizeSvg(text, options)
    // a file with nothing to take out is never made larger
    const same = !made.removed.length && !made.notes.length && made.text.length >= text.length
    const after = same ? text : made.text
    return {
      before: text,
      after,
      drawn: options.scale ? optimizeSvg(text, { ...options, scale: false }).text : after,
      removed: made.removed,
      notes: made.notes,
      facts: svgFacts(text),
      file: new File([after], `${baseName(file.name)}.min.svg`, { type: 'image/svg+xml' }),
    }
  },
} satisfies Record<string, (input: never) => Promise<unknown>>

export type DesignJobs = typeof jobs
export type DesignJob = keyof DesignJobs
export type DesignInput<N extends DesignJob> = Parameters<DesignJobs[N]>[0]
export type DesignResult<N extends DesignJob> = Awaited<ReturnType<DesignJobs[N]>>

export const svgOutput = (
  source: File,
  made: DesignResult<'svg'>,
  verdict?: string,
): OutputFile => ({
  file: made.file,
  sourceName: source.name,
  sourceSize: source.size,
  warning: [verdict, ...made.notes].filter(Boolean).join(' ') || undefined,
})

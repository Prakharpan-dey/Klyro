import type { SlidesRequest } from '@/workers/slides.worker'
import { inWorker } from '../inWorker'
import type { OutputFile, Progress } from '../types'
import type { PptxToPdfParams } from './pptxToPdf'

/** Off the page, where browsers save pictures at once instead of when they find the time. */
export const runPptxToPdf = (
  file: File,
  params: PptxToPdfParams,
  onProgress?: Progress,
  signal?: AbortSignal,
) =>
  inWorker<OutputFile>(
    () =>
      new Worker(new URL('../../workers/slides.worker.ts', import.meta.url), { type: 'module' }),
    { file, params } satisfies SlidesRequest,
    {
      signal,
      onProgress,
      failed: 'The work stopped before it was done. These slides may be too large for this browser',
    },
  )

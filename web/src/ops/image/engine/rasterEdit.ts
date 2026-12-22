import { renameWithExt } from '@/lib/imageMath'
import type { OutputFile, Progress } from '@/ops/types'
import { eachFile } from '../edit/edit'
import { runRaster } from './pool'
import type { RasterJob } from './raster'

/**
 * The same list of steps applied to every file, each in a worker, saved with
 * a suffix such as "-sharpened". This is what most of the editing tools call.
 */
export function editRaster(
  files: File[],
  job: RasterJob,
  opts: { label: string; suffix: string },
  onProgress?: Progress,
): Promise<OutputFile[]> {
  return eachFile(
    files,
    opts.label,
    async (file) => {
      const r = await runRaster(file, { quality: 0.92, ...job })
      return {
        file: new File([r.blob], renameWithExt(file.name, r.blob.type, opts.suffix), {
          type: r.blob.type,
        }),
        sourceName: file.name,
        sourceSize: file.size,
        width: r.width,
        height: r.height,
      }
    },
    onProgress,
  )
}

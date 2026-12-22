import { transformImage, type TransformParams } from '@/ops/image/engine/pipeline'
import { runRasterJob, type RasterJob } from '@/ops/image/engine/raster'

export type ImageJobRequest =
  | { id: number; kind: 'transform'; file: Blob; params: TransformParams }
  | { id: number; kind: 'raster'; file: Blob; job: RasterJob }

self.onmessage = async (event: MessageEvent<ImageJobRequest>) => {
  const request = event.data
  try {
    const result =
      request.kind === 'raster'
        ? await runRasterJob(request.file, request.job)
        : await transformImage(request.file, request.params)
    self.postMessage({ id: request.id, ok: true, result })
  } catch (err) {
    self.postMessage({
      id: request.id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    })
  }
}

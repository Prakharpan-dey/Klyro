import type { WorkerReply } from '@/ops/inWorker'
import { pptxToPdf, type PptxToPdfParams } from '@/ops/office/pptxToPdf'

export interface SlidesRequest {
  file: File
  params: PptxToPdfParams
}

const send = (reply: WorkerReply) => self.postMessage(reply)

self.onmessage = async ({ data }: MessageEvent<SlidesRequest>) => {
  try {
    const result = await pptxToPdf(data.file, data.params, (...progress) => send({ progress }))
    send({ result })
  } catch (err) {
    send({ error: err instanceof Error ? err.message : String(err) })
  }
}

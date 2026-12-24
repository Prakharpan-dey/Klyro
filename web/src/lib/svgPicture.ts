import { rasterizeSvg } from '@/ops/image/formats/svg'

/** An SVG of ours as a PNG of this width. */
export async function svgToPng(svg: string, width: number, background?: string): Promise<Blob> {
  const file = new File([svg], 'picture.svg', { type: 'image/svg+xml' })
  const made = await rasterizeSvg(file, {
    format: 'image/png',
    size: { mode: 'width', width },
    background,
  })
  return made.file
}

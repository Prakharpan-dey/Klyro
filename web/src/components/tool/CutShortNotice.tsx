import type { ToolFile } from '@/hooks/useToolFiles'

/** Names the photos that end early, which decode without complaint but not in full. */
export function CutShortNotice({ files }: { files: ToolFile[] }) {
  const names = files.filter((f) => f.meta?.cutShort).map((f) => f.file.name)
  if (!names.length) return null
  return (
    <p role="alert" className="mt-2 readout text-[10px] text-egress">
      {names.join(', ')} ended early, so part of the picture may be missing · try copying or
      downloading it again
    </p>
  )
}

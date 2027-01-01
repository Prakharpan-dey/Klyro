import { useRef, useState, type DragEvent } from 'react'
import { FilesIcon, FolderOpenIcon } from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import { readDropped, withPath, type PathFile } from '@/lib/dropped'
import { cn } from '@/lib/utils'

/** Takes many files, or a folder with everything in it. */
export function FolderDrop({
  onFiles,
  hint,
}: {
  onFiles: (files: PathFile[]) => void
  hint?: string
}) {
  const files = useRef<HTMLInputElement>(null)
  const folder = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const take = (list: FileList | null) => {
    if (list?.length) onFiles(Array.from(list, withPath))
  }
  const drop = (event: DragEvent) => {
    event.preventDefault()
    setOver(false)
    void readDropped(event.dataTransfer).then((all) => all.length && onFiles(all))
  }
  return (
    <div
      onDragOver={(event) => {
        event.preventDefault()
        setOver(true)
      }}
      onDragLeave={(event) => {
        // moving onto something inside the area is not leaving it
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false)
      }}
      onDrop={drop}
      className={cn(
        'flex min-h-28 flex-col items-center justify-center gap-3 border border-dashed border-line-strong p-4 py-5 text-center transition-colors',
        over && 'border-primary bg-primary/10',
      )}
    >
      <span className={cn('font-sans text-[14px] text-soft', over && 'text-foreground')}>
        {over ? 'Let go to add them' : 'Drop files or a folder here'}
      </span>
      <span className="flex flex-wrap justify-center gap-2">
        <Button variant="outline" size="sm" onClick={() => files.current?.click()}>
          <FilesIcon data-icon="inline-start" />
          CHOOSE FILES
        </Button>
        <Button variant="outline" size="sm" onClick={() => folder.current?.click()}>
          <FolderOpenIcon data-icon="inline-start" />
          CHOOSE A FOLDER
        </Button>
      </span>
      {hint && (
        <span className="max-w-[60ch] font-sans text-[12.5px] leading-relaxed text-faint">
          {hint}
        </span>
      )}
      <input
        ref={files}
        type="file"
        hidden
        multiple
        onChange={(event) => {
          take(event.target.files)
          event.target.value = ''
        }}
      />
      <input
        ref={(input) => {
          folder.current = input
          // no part of the types, and known to every browser
          input?.setAttribute('webkitdirectory', '')
        }}
        type="file"
        hidden
        onChange={(event) => {
          take(event.target.files)
          event.target.value = ''
        }}
      />
    </div>
  )
}

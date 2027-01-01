import { useId, useRef, useState, type DragEvent } from 'react'
import { cn } from '@/lib/utils'

interface DropzoneProps {
  onFiles: (files: File[]) => void
  accept?: string[]
  multiple?: boolean
  className?: string
  hint?: string
}

export function Dropzone({ onFiles, accept, multiple = true, className, hint }: DropzoneProps) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const hintId = useId()

  const take = (list: FileList | null) => {
    if (!list?.length) return
    const files = Array.from(list)
    onFiles(multiple ? files : files.slice(0, 1))
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    take(e.dataTransfer.files)
  }

  return (
    // the whole area takes a click; the button in it is what a keyboard finds
    <div
      onClick={() => input.current?.click()}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={(e) => {
        // moving onto something inside the area is not leaving it
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false)
      }}
      onDrop={onDrop}
      className={cn(
        'flex min-h-24 cursor-pointer flex-col items-center justify-center gap-3 border border-dashed border-line-strong p-4 py-5 text-center transition-colors',
        'hover:border-primary/70 hover:bg-primary/5',
        over && 'border-primary bg-primary/10',
        className,
      )}
    >
      <span className={cn('font-sans text-[14px] text-soft', over && 'text-foreground')}>
        {over ? 'Let go to add them' : `Drop ${multiple ? 'files' : 'a file'} here`}
      </span>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          input.current?.click()
        }}
        aria-describedby={hint ? hintId : undefined}
        className="tap border border-primary bg-primary/12 px-5 py-3 font-mono text-[12px] leading-none tracking-[0.08em] text-primary-hover uppercase transition-colors outline-none hover:bg-primary/20 focus-visible:ring-2 focus-visible:ring-primary/60"
      >
        {multiple ? 'Choose files' : 'Choose a file'}
      </button>
      {hint && (
        <span
          id={hintId}
          className="max-w-[60ch] font-sans text-[12.5px] leading-relaxed text-faint"
        >
          {hint}
        </span>
      )}
      <input
        ref={input}
        type="file"
        hidden
        multiple={multiple}
        accept={accept?.join(',')}
        // a click made by the code above would otherwise come round to the area again
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          take(e.target.files)
          e.target.value = ''
        }}
      />
    </div>
  )
}

import { useId, useRef, useState, type DragEvent, type Ref } from 'react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { formatBytes } from '@/lib/format'
import { cn } from '@/lib/utils'
import { readText } from '@/ops/data/source'

/** A box to type or paste into, that also takes a file, opened or dropped on it. */
export function SourceBox({
  label,
  value,
  onChange,
  onName,
  placeholder,
  rows = 6,
  accept,
  most = 5,
  prose = false,
  area,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  /** told the name of a file that was opened */
  onName?: (name: string) => void
  placeholder?: string
  rows?: number
  accept?: string
  /** megabytes; more than a few in a text box makes the whole page slow */
  most?: number
  /** sentences, broken between words; otherwise anywhere, for codes and addresses */
  prose?: boolean
  /** the box itself, for buttons that write into it */
  area?: Ref<HTMLTextAreaElement>
}) {
  const id = useId()
  const picker = useRef<HTMLInputElement>(null)
  const [problem, setProblem] = useState<string>()

  const open = async (file: File | undefined) => {
    if (!file) return
    setProblem(undefined)
    if (file.size > most * 1024 * 1024) {
      setProblem(`${file.name} is ${formatBytes(file.size)}; up to ${most} MB fits in this box`)
      return
    }
    try {
      onChange((await readText(file)).text)
      onName?.(file.name)
    } catch (err) {
      setProblem(`${file.name}: ${err instanceof Error ? err.message : err}`)
    }
  }
  const drop = (event: DragEvent) => {
    if (!event.dataTransfer.files.length) return
    // left alone, the browser would leave the page and open the file
    event.preventDefault()
    void open(event.dataTransfer.files[0])
  }

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex min-h-7 items-center justify-between gap-3">
        <Label htmlFor={id} className="label">
          {label}
        </Label>
        <span className="flex gap-1.5">
          {value && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onChange('')}
              aria-label={`Clear: ${label}`}
              className="h-7 px-2 text-[10px] tracking-[0.1em]"
            >
              CLEAR
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => picker.current?.click()}
            aria-label={`Open a file: ${label}`}
            className="h-7 px-2 text-[10px] tracking-[0.1em]"
          >
            OPEN A FILE
          </Button>
        </span>
        <input
          ref={picker}
          type="file"
          accept={accept}
          tabIndex={-1}
          aria-hidden
          className="hidden"
          onChange={(e) => {
            void open(e.target.files?.[0])
            // the same file can be opened again after a change
            e.target.value = ''
          }}
        />
      </div>
      <Textarea
        ref={area}
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()}
        onDrop={drop}
        rows={rows}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        placeholder={placeholder}
        className={cn(
          'font-mono text-[11.5px] whitespace-pre-wrap',
          prose ? 'break-words' : 'break-all',
          rows > 14 ? 'max-h-[560px]' : 'max-h-80',
        )}
        style={{ minHeight: `${rows * 1.4 + 1}rem` }}
      />
      {problem && (
        <p role="alert" className="font-sans text-[12px] text-destructive">
          {problem}
        </p>
      )}
    </div>
  )
}

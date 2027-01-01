import { useState } from 'react'
import { DownloadSimpleIcon, XIcon } from '@phosphor-icons/react'
import { toast } from 'sonner'
import { Dropzone } from '@/components/console/Dropzone'
import { Field } from '@/components/console/Field'
import { Panel } from '@/components/console/Panel'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/hooks/useToolFiles'
import { Button } from '@/components/ui/button'
import { saveFile, saveZip } from '@/lib/download'
import { formatBytes } from '@/lib/format'
import { formatPageList } from '@/lib/pageRange'
import { useFileJob } from '@/hooks/useFileJob'
import { cn } from '@/lib/utils'
import {
  changeAttachments,
  namesForAdded,
  readAttachments,
  type Attachment,
} from '@/ops/pdf/inspect/attachments'
import { baseName } from '@/ops/names'
import { ReadProblem } from '@/components/tool/ReadProblem'
import { useFileRead } from '@/hooks/useFileRead'
import { meta } from './meta'

interface Plan {
  file: File
  remove: number[]
  add: File[]
}

const EMPTY: Pick<Plan, 'remove' | 'add'> = { remove: [], add: [] }

/** Unpacked, and typed as plain bytes so that no browser tries to show it. */
async function unpacked(item: Attachment): Promise<File> {
  const bytes = await item.read()
  if (item.size !== undefined && item.size !== bytes.length) {
    toast.warning(
      `${item.name} is ${formatBytes(bytes.length)}, but the PDF says ${formatBytes(item.size)}. It may be incomplete.`,
    )
  }
  return new File([bytes as BlobPart], item.name, { type: 'application/octet-stream' })
}

export default function AttachmentsTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const file = files.list[0]
  const read = useFileRead(files.list, readAttachments).get(file)
  const [plan, setPlan] = useState<Plan | null>(null)
  const [saving, setSaving] = useState(false)

  const items = read?.value
  const { remove, add } = plan?.file === file && plan ? plan : EMPTY
  const busy = job.status === 'running'
  const kept = items?.filter((a) => !remove.includes(a.id)) ?? []
  const newNames = namesForAdded(
    kept.map((a) => a.name),
    add.map((f) => f.name),
  )

  const change = (next: Partial<Plan>) => {
    if (busy) return
    setPlan({ file, remove, add, ...next })
    job.reset()
  }

  const save = async (list: Attachment[]) => {
    setSaving(true)
    const good: File[] = []
    const failed: string[] = []
    for (const item of list) {
      try {
        good.push(await unpacked(item))
      } catch (err) {
        failed.push(err instanceof Error ? err.message : `${item.name} could not be saved`)
      }
    }
    if (good.length === 1) saveFile(good[0], good[0].name)
    else if (good.length) await saveZip(good, `${baseName(file.name)}-attachments.zip`)
    if (failed.length) toast.error(failed.join(' · '))
    setSaving(false)
  }

  const run = () =>
    job.run(async (progress) => {
      progress(0, 1, file.name)
      const out = await changeAttachments(file, { remove, add })
      progress(1, 1, 'Done')
      return [out]
    })

  const changes = [
    add.length ? `${add.length} to add` : '',
    remove.length ? `${remove.length} to remove` : '',
  ].filter(Boolean)

  const workbench = items ? (
    <Panel
      label="C · Files inside"
      meta={
        <span className="text-dim">
          {items.length ? `${items.length} file${items.length === 1 ? '' : 's'}` : 'None'}
        </span>
      }
    >
      {items.length > 0 ? (
        <>
          <ul className="mt-3.5 flex flex-col gap-px border border-line-soft bg-line-soft">
            {items.map((a) => {
              const gone = remove.includes(a.id)
              return (
                <li
                  key={a.id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-well px-3 py-2.5"
                >
                  <div className="min-w-[180px] flex-1">
                    <div
                      className={cn(
                        'font-sans text-[12.5px] break-all text-foreground',
                        gone && 'text-dim line-through',
                      )}
                    >
                      {a.name}
                    </div>
                    <div className="readout text-dim">
                      {a.size === undefined ? 'size not recorded' : formatBytes(a.size)}
                      {a.pages.length > 0 &&
                        ` · clipped to page ${formatPageList([...a.pages].sort((x, y) => x - y))}`}
                    </div>
                    {a.description && (
                      <div className="font-sans text-[12px] break-words text-soft">
                        {a.description}
                      </div>
                    )}
                  </div>
                  <label className="flex items-center gap-2 font-sans text-[12.5px] text-soft">
                    <input
                      type="checkbox"
                      checked={gone}
                      disabled={busy}
                      aria-label={`Remove ${a.name}`}
                      onChange={() =>
                        change({
                          remove: gone ? remove.filter((id) => id !== a.id) : [...remove, a.id],
                        })
                      }
                      className="size-3.5 accent-primary"
                    />
                    Remove
                  </label>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={saving}
                    aria-label={`Save ${a.name}`}
                    onClick={() => save([a])}
                    className="tracking-[0.1em]"
                  >
                    <DownloadSimpleIcon data-icon="inline-start" />
                    SAVE
                  </Button>
                </li>
              )
            })}
          </ul>
          {items.length > 1 && (
            <Button
              variant="outline"
              disabled={saving}
              onClick={() => save(items)}
              className="mt-3 tracking-[0.1em]"
            >
              <DownloadSimpleIcon data-icon="inline-start" />
              SAVE ALL (.ZIP)
            </Button>
          )}
          <p className="mt-3 font-sans text-[12px] text-egress">
            Files from a sender you do not know can be harmful. Klyro never opens them.
          </p>
        </>
      ) : (
        <p className="mt-3.5 font-sans text-[12.5px] text-faint">
          No files are attached to this PDF.
        </p>
      )}

      <div className="label mt-5">Add files</div>
      {add.length > 0 && (
        <ul className="mt-2 flex flex-col gap-px border border-line-soft bg-line-soft">
          {add.map((f, i) => (
            <li key={i} className="flex items-center gap-3 bg-well px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="font-sans text-[12.5px] break-all text-foreground">
                  {newNames[i]}
                </div>
                <div className="readout text-dim">
                  {formatBytes(f.size)}
                  {/ \(\d+\)(\.[^.]*)?$/.test(newNames[i]) &&
                    newNames[i] !== f.name &&
                    ' · renamed, that name is taken'}
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                aria-label={`Do not add ${newNames[i]}`}
                onClick={() => change({ add: add.filter((_, k) => k !== i) })}
                className="reach p-1.5 text-dim hover:text-foreground"
              >
                <XIcon className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Dropzone
        className="mt-2"
        onFiles={(incoming) => change({ add: [...add, ...incoming] })}
        hint="Any kind of file, to put inside the PDF"
      />
    </Panel>
  ) : undefined

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      workbench={workbench}
      runLabel="SAVE PDF"
      onRun={run}
      canRun={Boolean(items) && changes.length > 0}
      footnote={changes.length ? changes.join(' · ') : undefined}
      settings={
        <Field label="How it works">
          <p className="font-sans text-[12.5px] leading-relaxed text-soft">
            Save any file from the list as it is. To change the PDF, tick files to remove or add new
            ones, then save a new copy of it.
          </p>
          {file && !read && (
            <p className="font-sans text-[12.5px] leading-relaxed text-faint">Looking inside…</p>
          )}
          {read?.error && <ReadProblem error={read.error} />}
          {items && !changes.length && (
            <p className="font-sans text-[12.5px] leading-relaxed text-faint">
              Nothing to change yet
            </p>
          )}
        </Field>
      }
    />
  )
}

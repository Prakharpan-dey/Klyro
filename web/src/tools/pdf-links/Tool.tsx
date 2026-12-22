import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Panel } from '@/components/console/Panel'
import { Segmented } from '@/components/console/Segmented'
import { CopyButton } from '@/components/tool/CopyButton'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useStaleReset } from '@/components/tool/useStaleReset'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { useFileJob } from '@/lib/useFileJob'
import { keepGood } from '@/ops/batch'
import {
  linksToCsv,
  readLinks,
  removeLinks,
  webAddresses,
  type FoundLink,
  type LinkKind,
} from '@/ops/pdf/links'
import { baseName } from '@/ops/pdf/load'
import type { OutputFile } from '@/ops/types'
import { ReadProblem } from '@/components/tool/ReadProblem'
import { useFileRead } from '@/components/tool/useFileRead'
import { meta } from './meta'

type Task = 'csv' | 'remove'
type Which = 'all' | 'web'

/** Rows drawn per file; the CSV always has them all. */
const SHOWN = 300

const KINDS: { kind: LinkKind; one: string; many: string }[] = [
  { kind: 'web', one: 'web', many: 'web' },
  { kind: 'email', one: 'email', many: 'email' },
  { kind: 'page', one: 'to a page', many: 'to pages' },
  { kind: 'other', one: 'other', many: 'other' },
]

function tally(links: FoundLink[]) {
  return KINDS.map(({ kind, one, many }) => {
    const n = links.filter((l) => l.kind === kind).length
    return n ? `${n} ${n === 1 ? one : many}` : ''
  })
    .filter(Boolean)
    .join(' · ')
}

export default function LinksTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [task, setTask] = useState<Task>('csv')
  const [which, setWhich] = useState<Which>('all')
  useStaleReset(job, [task, which])
  const reads = useFileRead(files.list, readLinks)

  const readable = files.list.some((f) => reads.get(f)?.value)
  const pending = files.list.some((f) => !reads.has(f))
  const all = files.list.flatMap((f) => reads.get(f)?.value ?? [])
  const addresses = webAddresses(all)
  const matching = task === 'remove' && which === 'web' ? addresses.length : all.length

  const saveCsv = async (): Promise<OutputFile[]> => {
    const good = files.list.filter((f) => reads.get(f)?.value)
    const failed = files.list.filter((f) => reads.get(f)?.error)
    const csv = linksToCsv(good.map((f) => ({ name: f.name, links: reads.get(f)!.value! })))
    const name = good.length === 1 ? `${baseName(good[0].name)}-links.csv` : 'links.csv'
    return [
      {
        file: new File([csv], name, { type: 'text/csv' }),
        sourceName: good[0].name,
        sourceSize: good.reduce((n, f) => n + f.size, 0),
        note: `${all.length} link${all.length === 1 ? '' : 's'}`,
        warning: failed.length
          ? `Skipped: ${failed.map((f) => reads.get(f)!.error).join(' · ')}`
          : undefined,
      },
    ]
  }

  const run = () =>
    job.run(async (progress) => {
      if (task === 'csv') return saveCsv()
      const settled: PromiseSettledResult<OutputFile>[] = []
      for (const [i, file] of files.list.entries()) {
        progress(i, files.list.length, file.name)
        settled.push(...(await Promise.allSettled([removeLinks(file, which)])))
      }
      progress(files.list.length, files.list.length, 'Done')
      return keepGood(files.list, settled)
    })

  const workbench = files.list.length ? (
    <Panel
      label="C · Links found"
      meta={
        addresses.length > 0 && (
          <CopyButton value={addresses.join('\n')} label="web addresses" className="p-0">
            Copy {addresses.length} web address{addresses.length === 1 ? '' : 'es'}
          </CopyButton>
        )
      }
    >
      <div className="mt-3.5 flex flex-col gap-3">
        {files.files.map(({ id, file }) => {
          const read = reads.get(file)
          const links = read?.value
          return (
            <section key={id} aria-label={file.name} className="border border-line-soft bg-well">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-3 py-2">
                <span className="min-w-0 truncate font-sans text-[13px] text-foreground">
                  {file.name}
                </span>
                <span className="readout text-[10px] text-dim">
                  {!read ? 'Reading…' : links && (links.length ? tally(links) : 'No links')}
                </span>
              </div>
              {read?.error && (
                <div className="px-3 pb-2">
                  <ReadProblem error={read.error} />
                </div>
              )}
              {links && links.length > 0 && (
                <div className="max-h-[420px] overflow-y-auto border-t border-line-soft">
                  <table className="w-full border-collapse text-left">
                    <thead className="sticky top-0 bg-panel">
                      <tr className="readout text-[10px] text-faint">
                        <th className="px-3 py-1.5 font-normal">Page</th>
                        <th className="px-2 py-1.5 font-normal">Type</th>
                        <th className="w-full px-3 py-1.5 font-normal">Leads to</th>
                      </tr>
                    </thead>
                    <tbody>
                      {links.slice(0, SHOWN).map((l, i) => (
                        <tr key={i} className="border-t border-line-soft align-top">
                          <td className="readout px-3 py-1.5 text-[10px] text-dim">{l.page + 1}</td>
                          <td className="readout px-2 py-1.5 text-[10px] text-dim">{l.kind}</td>
                          {/* text on purpose: the address comes from an unknown file */}
                          <td className="px-3 py-1.5 font-mono text-[11.5px] break-all text-soft">
                            {l.target === undefined ? l.address : `Page ${l.target + 1}`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {links.length > SHOWN && (
                    <p className="border-t border-line-soft px-3 py-2 font-sans text-[12px] text-faint">
                      The first {SHOWN} of {links.length}. The CSV has them all.
                    </p>
                  )}
                </div>
              )}
            </section>
          )
        })}
      </div>
    </Panel>
  ) : undefined

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      workbench={workbench}
      runLabel={task === 'csv' ? 'SAVE AS CSV' : 'REMOVE LINKS'}
      onRun={run}
      canRun={!pending && matching > 0}
      settings={
        <>
          <Field label="What to do">
            <Segmented
              label="What to do"
              value={task}
              onChange={(v) => setTask(v)}
              options={[
                { value: 'csv', label: 'List as CSV' },
                { value: 'remove', label: 'Remove' },
              ]}
            />
          </Field>
          {task === 'remove' && (
            <Field label="Links to remove">
              <Segmented
                label="Links to remove"
                value={which}
                onChange={(v) => setWhich(v)}
                options={[
                  { value: 'all', label: 'All links' },
                  { value: 'web', label: 'Web only' },
                ]}
              />
            </Field>
          )}
          {readable && !pending && !matching && (
            <p role="status" className="font-sans text-[12.5px] text-egress">
              {all.length ? 'There are no web links to remove.' : 'No links were found.'}
            </p>
          )}
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            {task === 'csv'
              ? 'One table for all the files, with a column for the file name.'
              : 'The text on the page stays. A reader may still turn a printed address into a link by itself, and links in bookmarks are left alone.'}
          </p>
        </>
      }
    />
  )
}

import { useEffect, useMemo, useState } from 'react'
import { LockIcon, WarningIcon } from '@phosphor-icons/react'
import { Panel } from '@/components/console/Panel'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { Button } from '@/components/ui/button'
import { saveFile } from '@/lib/download'
import { formatBytes } from '@/lib/format'
import { useFileJob } from '@/lib/useFileJob'
import { cn } from '@/lib/utils'
import { baseName } from '@/ops/files/read'
import { entryToFile, readZip, rezipEntries, type ZipEntry, type ZipListing } from '@/ops/files/zip'
import { meta } from './meta'

export default function ZipExtractTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const file = files.list[0]
  const [read, setRead] = useState<{ file?: File; listing?: ZipListing; error?: string }>({})
  const [selected, setSelected] = useState<Set<number>>(new Set())

  useEffect(() => {
    if (!file) return
    let cancelled = false
    readZip(file)
      .then((listing) => {
        if (cancelled) return
        setRead({ file, listing })
        setSelected(new Set())
      })
      .catch((err) => {
        if (cancelled) return
        setRead({
          file,
          error: err instanceof Error ? err.message : 'This archive could not be read',
        })
      })
    return () => {
      cancelled = true
    }
  }, [file])

  const current = read.file === file ? read : {}
  const listing = current.listing
  // folders hold nothing to save; encrypted entries cannot be opened
  const rows = useMemo(
    () => (listing?.entries ?? []).map((entry, i) => ({ entry, i })).filter((r) => !r.entry.dir),
    [listing],
  )
  const openable = rows.filter((r) => !r.entry.encrypted)
  const locked = rows.length - openable.length
  const unsafe = rows.filter((r) => r.entry.unsafe).length
  const picked = openable.filter((r) => selected.has(r.i))
  const allPicked = openable.length > 0 && picked.length === openable.length

  const toggle = (i: number) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(i)) next.delete(i)
      else next.add(i)
      return next
    })

  const save = (entries: ZipEntry[], suffix: string) =>
    job.run(async (progress, signal) => {
      let out: File
      if (entries.length === 1) {
        progress(0, 1, entries[0].name)
        out = await entryToFile(file, entries[0], signal)
      } else {
        out = await rezipEntries(file, entries, `${baseName(file.name)}-${suffix}`, {
          signal,
          onProgress: (f, label) => progress(f, 1, label),
        })
      }
      progress(1, 1, 'Done')
      // the button said save, so save rather than make them press it twice
      saveFile(out, out.name)
      return [
        {
          file: out,
          sourceName: file.name,
          sourceSize: file.size,
          note: entries.length === 1 ? entries[0].safePath : `${entries.length} files`,
        },
      ]
    })

  const workbench = file ? (
    <Panel
      label="C · Contents"
      tone="deep"
      meta={
        current.error ? (
          <span className="text-destructive">Refused</span>
        ) : listing ? (
          <span className="text-local">
            {rows.length} file{rows.length === 1 ? '' : 's'} · {formatBytes(listing.totalSize)}{' '}
            unpacked
          </span>
        ) : (
          <span className="text-dim">Reading…</span>
        )
      }
    >
      {current.error && (
        <p role="alert" className="mt-3.5 font-sans text-[12.5px] text-destructive">
          {current.error}
        </p>
      )}

      {listing && (
        <div className="mt-3.5 flex flex-col gap-3">
          {locked > 0 && (
            <p role="status" className="flex items-start gap-2 font-sans text-[12.5px] text-egress">
              <LockIcon className="mt-0.5 shrink-0" />
              {locked === rows.length
                ? 'Every file in this archive is password-protected. Klyro cannot open encrypted zip entries, so there is nothing it can save.'
                : `${locked} file${locked === 1 ? ' is' : 's are'} password-protected and cannot be opened here. The rest can.`}
            </p>
          )}
          {unsafe > 0 && (
            <p className="flex items-start gap-2 font-sans text-[12.5px] text-egress">
              <WarningIcon className="mt-0.5 shrink-0" />
              {unsafe} name{unsafe === 1 ? ' tries' : 's try'} to reach outside the folder it is
              unpacked into. They are saved under the cleaned name shown beneath.
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 font-sans text-[12.5px] text-soft">
              <input
                type="checkbox"
                checked={allPicked}
                disabled={!openable.length}
                onChange={() =>
                  setSelected(allPicked ? new Set() : new Set(openable.map((r) => r.i)))
                }
                className="size-3.5 accent-primary"
              />
              Select all
            </label>
            <Button
              variant="outline"
              size="sm"
              disabled={!openable.length || job.status === 'running'}
              onClick={() =>
                save(
                  openable.map((r) => r.entry),
                  'all',
                )
              }
              className="tracking-[0.1em]"
            >
              SAVE ALL
            </Button>
          </div>

          <div className="max-h-[480px] overflow-y-auto border border-line-soft">
            <table className="w-full border-collapse text-left">
              <thead className="sticky top-0 bg-panel">
                <tr className="readout text-[10px] text-faint">
                  <th className="w-8 px-3 py-2" />
                  <th className="px-2 py-2 font-normal">Path</th>
                  <th className="px-2 py-2 text-right font-normal">Size</th>
                  <th className="hidden px-3 py-2 text-right font-normal sm:table-cell">Date</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ entry, i }) => (
                  <tr
                    key={i}
                    data-entry={entry.name}
                    className={cn(
                      'border-t border-line-soft bg-well',
                      entry.encrypted && 'opacity-60',
                    )}
                  >
                    <td className="px-3 py-1.5 align-top">
                      <input
                        type="checkbox"
                        aria-label={`Select ${entry.name}`}
                        checked={selected.has(i)}
                        disabled={entry.encrypted}
                        onChange={() => toggle(i)}
                        className="size-3.5 accent-primary"
                      />
                    </td>
                    <td className="min-w-0 px-2 py-1.5 align-top">
                      <div className="font-mono text-[11.5px] break-all text-soft">
                        {entry.encrypted && <LockIcon className="mr-1 inline text-egress" />}
                        {entry.name}
                      </div>
                      {entry.unsafe && (
                        <div className="readout text-[10px] normal-case text-egress">
                          saves as {entry.safePath || '(no usable name)'}
                        </div>
                      )}
                    </td>
                    <td className="readout px-2 py-1.5 text-right align-top text-[10px] whitespace-nowrap text-dim">
                      {formatBytes(entry.size)}
                    </td>
                    <td className="readout hidden px-3 py-1.5 text-right align-top text-[10px] whitespace-nowrap text-dim sm:table-cell">
                      {entry.date?.toLocaleString(undefined, {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      }) ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Panel>
  ) : undefined

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      workbench={workbench}
      runLabel={
        picked.length > 1
          ? `SAVE ${picked.length} AS .ZIP`
          : picked.length
            ? 'SAVE FILE'
            : 'SAVE SELECTED'
      }
      onRun={() =>
        save(
          picked.map((r) => r.entry),
          'selected',
        )
      }
      canRun={picked.length > 0}
      cancellable
      footnote="Read in this tab. One file saves as itself, several as a fresh zip."
      settings={
        <p className="font-sans text-[12px] leading-relaxed text-faint">
          Tick the files you want below. Every file is checked against the checksum stored in the
          archive as it is unpacked, so a damaged download shows up as an error instead of a broken
          file.
        </p>
      }
    />
  )
}

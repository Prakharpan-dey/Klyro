import { useState } from 'react'
import { CheckIcon, CopyIcon } from '@phosphor-icons/react'
import { toast } from 'sonner'
import { Field } from '@/components/console/Field'
import { Panel } from '@/components/console/Panel'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { Input } from '@/components/ui/input'
import { formatBytes } from '@/lib/format'
import { useFileJob } from '@/lib/useFileJob'
import { cn } from '@/lib/utils'
import {
  findMatches,
  guessAlgorithm,
  hashFile,
  hashReport,
  HASHES,
  normalizeHash,
  SHA_LIMIT,
  type FileHashes,
} from '@/ops/files/hash'
import { meta } from './meta'

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      toast.error('The browser would not allow copying here')
    }
  }
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`Copy ${label}`}
      className="shrink-0 p-1 text-dim hover:text-foreground"
    >
      {copied ? <CheckIcon className="text-local" /> : <CopyIcon />}
    </button>
  )
}

export default function FileHashTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [computed, setResults] = useState<FileHashes[]>([])
  // shown only beside the run that made them: once the staged files change the
  // job resets, and digests of files no longer here would read as current
  const results = job.status === 'done' ? computed : []
  const [pasted, setPasted] = useState('')

  const anyHuge = files.list.some((f) => f.size > SHA_LIMIT)
  const wanted = normalizeHash(pasted)
  const matches = findMatches(pasted, results)
  const guess = guessAlgorithm(pasted)

  const run = () =>
    job.run(async (progress, signal) => {
      setResults([])
      const out: FileHashes[] = []
      const n = files.list.length
      for (const [i, file] of files.list.entries()) {
        progress(i, n, file.name)
        out.push(
          await hashFile(file, {
            signal,
            // one file reads as a percentage, several as "2 / 5"
            onProgress: (f) => progress(n === 1 ? f : i + f, n, file.name),
          }),
        )
      }
      setResults(out)
      progress(n, n, 'Done')
      const name = n === 1 ? `${files.list[0].name}.checksums.txt` : 'checksums.txt'
      return [
        {
          file: new File([hashReport(out)], name, { type: 'text/plain' }),
          sourceName: name,
          sourceSize: files.list.reduce((s, f) => s + f.size, 0),
          note: `${n} file${n === 1 ? '' : 's'} · 6 digests`,
        },
      ]
    })

  const workbench = results.length ? (
    <Panel
      label="C · Digests"
      tone="deep"
      meta={
        <span className="text-local">
          {results.length} file{results.length === 1 ? '' : 's'}
        </span>
      }
    >
      <div className="mt-3.5 flex flex-col gap-4">
        {results.map((r, i) => (
          <div
            key={`${r.name}-${i}`}
            className="flex flex-col gap-px border border-line-soft bg-line-soft"
          >
            <div className="flex items-baseline justify-between gap-3 bg-well px-3 py-2">
              <span className="truncate font-sans text-[12.5px] text-foreground" title={r.name}>
                {r.name}
              </span>
              <span className="readout shrink-0 text-[10px] text-dim">{formatBytes(r.size)}</span>
            </div>
            {HASHES.map((h) => {
              const value = r.hashes[h.id]
              const hit = Boolean(value && wanted && value === wanted)
              return (
                <div
                  key={h.id}
                  data-hash={h.id}
                  className={cn(
                    'flex items-center gap-3 bg-well px-3 py-1.5',
                    hit && 'bg-local/10',
                  )}
                >
                  <span className="readout w-16 shrink-0 text-[10px] text-faint">{h.label}</span>
                  <code
                    className={cn(
                      'min-w-0 flex-1 font-mono text-[11.5px] break-all',
                      hit ? 'text-local' : value ? 'text-soft' : 'text-dim',
                    )}
                  >
                    {value ?? 'skipped: over 2 GB, see below'}
                  </code>
                  {value && <CopyButton value={value} label={`${h.label} of ${r.name}`} />}
                </div>
              )
            })}
          </div>
        ))}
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
      outputLabel="D · Report"
      runLabel="HASH"
      onRun={run}
      cancellable
      intakeHint="Any file, as many as you like"
      footnote="Read from your disk in this tab. Nothing is uploaded."
      settings={
        <>
          <Field label="Compare with" htmlFor="hash-paste">
            <Input
              id="hash-paste"
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              placeholder="Paste a hash from the download page"
              spellCheck={false}
              autoComplete="off"
              className="h-10 font-mono text-[12px]"
            />
            {wanted && (
              <p
                role="status"
                data-match={results.length ? (matches.length ? 'yes' : 'no') : 'pending'}
                className={cn(
                  'readout text-[10px] normal-case',
                  !results.length
                    ? 'text-faint'
                    : matches.length
                      ? 'text-local'
                      : 'text-destructive',
                )}
              >
                {!results.length
                  ? `Looks like ${guess ?? 'no hash Klyro knows'}. Press hash to check.`
                  : matches.length
                    ? `Match: ${matches.map((m) => `${m.algorithm} of ${m.file}`).join(', ')}`
                    : `No match. None of the ${results.length * HASHES.length} digests equal this${guess ? ` ${guess}` : ''}.`}
              </p>
            )}
          </Field>

          <p className="font-sans text-[12px] leading-relaxed text-faint">
            MD5 and SHA-1 are fine for spotting a broken download, but someone determined can make
            two different files share one. Prefer SHA-256 when the publisher gives it.
            {anyHuge &&
              ' Files over 2 GB get MD5 and CRC32 only: the browser computes SHA in one piece and would run out of memory.'}
          </p>
        </>
      }
    />
  )
}

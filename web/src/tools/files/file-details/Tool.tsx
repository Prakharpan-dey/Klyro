import { useEffect, useState } from 'react'
import { Dropzone } from '@/components/console/Dropzone'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, Notes, SaveText } from '@/components/tool/LiveText'
import { ValueRows, type ValueRow } from '@/components/tool/ValueRows'
import { formatBytes } from '@/lib/format'
import { fileDetails, hexLines, type FileDetails } from '@/ops/files/details'
import { meta } from './meta'

const MOST = 50

interface Entry {
  id: string
  file: File
  made?: FileDetails
}

const when = (ms: number) =>
  new Date(ms).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })

function rowsOf({ file, made }: Entry): ValueRow[] {
  if (!made) return []
  return [
    { label: 'It is', value: made.kind.label },
    {
      label: 'File size',
      value: formatBytes(file.size),
      note: `${file.size.toLocaleString('en')} byte${file.size === 1 ? '' : 's'}`,
    },
    ...made.rows,
    // a file that was only made in this browser has no date of its own
    ...(file.lastModified ? [{ label: 'Last changed', value: when(file.lastModified) }] : []),
  ]
}

const asText = (entry: Entry) =>
  [
    entry.file.name,
    ...rowsOf(entry).map(
      ({ label, value, note }) => `  ${label}: ${value}${note ? ` (${note})` : ''}`,
    ),
    ...(entry.made?.warning ? [`  ${entry.made.warning}`] : []),
    '',
  ].join('\n')

export default function FileDetailsTool() {
  const [entries, setEntries] = useState<Entry[]>([])
  const [cut, setCut] = useState(false)

  const add = (files: File[]) => {
    const room = MOST - entries.length
    setCut(files.length > room)
    const next = files
      .slice(0, Math.max(0, room))
      .map((file) => ({ id: crypto.randomUUID(), file }))
    setEntries([...entries, ...next])
  }

  // one after the other, as a large picture takes a lot of memory while it is read
  const next = entries.find(({ made }) => !made)
  useEffect(() => {
    if (!next) return
    let live = true
    void fileDetails(next.file)
      .catch((): FileDetails => ({
        kind: { label: 'Could not be read', family: 'unknown', endings: [] },
        problem: 'The browser could not open it. It may have been moved or changed.',
        rows: [],
        start: new Uint8Array(),
      }))
      .then((made) => {
        if (live)
          setEntries((old) => old.map((each) => (each.id === next.id ? { ...each, made } : each)))
      })
    return () => {
      live = false
    }
  }, [next])

  return (
    <LiveLayout
      meta={meta}
      settings={
        <>
          <Dropzone onFiles={add} hint="Any file at all, as many as 50 at once" />
          {cut && (
            <p role="status" className="font-sans text-[12.5px] text-egress">
              Only {MOST} files are shown at once.
            </p>
          )}
        </>
      }
      footnote="Read from your disk in this tab"
      resultLabel="B · What they are"
      resultMeta={
        entries.length ? (
          <button
            type="button"
            onClick={() => {
              setEntries([])
              setCut(false)
            }}
            className="reach text-local hover:text-foreground"
          >
            Clear
          </button>
        ) : undefined
      }
    >
      {!entries.length ? (
        <Hint>Add a file, and what it really is shows here.</Hint>
      ) : (
        <>
          {entries.map((entry) => (
            <section key={entry.id} className="mt-3.5" aria-busy={!entry.made}>
              <h2
                className="truncate font-sans text-[13px] text-foreground"
                title={entry.file.name}
              >
                {entry.file.name}
              </h2>
              {entry.made ? (
                <>
                  <Notes
                    notes={[entry.made.warning, entry.made.problem].filter(
                      (note) => note !== undefined,
                    )}
                  />
                  <ValueRows label={`About ${entry.file.name}`} rows={rowsOf(entry)} />
                  {entry.made.start.length > 0 && (
                    <details className="mt-2">
                      <summary className="reach cursor-pointer font-sans text-[12px] text-dim hover:text-foreground">
                        Its first bytes
                      </summary>
                      <pre className="mt-2 overflow-x-auto border border-line-soft bg-well p-3 font-mono text-[12px] leading-relaxed text-soft">
                        {hexLines(entry.made.start, 128)}
                      </pre>
                    </details>
                  )}
                </>
              ) : (
                <Hint>Reading…</Hint>
              )}
            </section>
          ))}
          {!next && (
            <div className="mt-3.5">
              <SaveText text={entries.map(asText).join('\n')} name="file-details.txt">
                SAVE AS TEXT
              </SaveText>
            </div>
          )}
        </>
      )}
    </LiveLayout>
  )
}

import { useEffect, useMemo, useState } from 'react'
import { FolderDrop } from '@/components/console/FolderDrop'
import { Panel } from '@/components/console/Panel'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, Notes, Problem, SaveText } from '@/components/tool/LiveText'
import { ValueRows } from '@/components/tool/ValueRows'
import { Progress } from '@/components/ui/progress'
import { MOST_FILES, type PathFile } from '@/lib/dropped'
import { formatBytes, plural } from '@/lib/format'
import {
  byEnding,
  findSame,
  firstDifference,
  sameCsv,
  spareBytes,
  type SameGroup,
} from '@/ops/files/same'
import { hexLines } from '@/ops/files/details'
import { meta } from './meta'

const SHOWN = 100
const LARGEST = 20

interface Pair {
  at?: number
  /** the bytes around it, of both */
  around: [Uint8Array, Uint8Array]
  from: number
}

interface Found {
  of: PathFile[]
  groups?: SameGroup[]
  pair?: Pair
  problem?: string
}

async function comparePair([one, other]: PathFile[], signal: AbortSignal): Promise<Pair> {
  const at = await firstDifference(one.file, other.file, { signal })
  const from = Math.max(0, (at ?? 0) - ((at ?? 0) % 16) - 16)
  const [a, b] = await Promise.all(
    [one, other].map(
      async ({ file }) => new Uint8Array(await file.slice(from, from + 64).arrayBuffer()),
    ),
  )
  return { at, around: [a, b], from }
}

function FileNames({ files }: { files: PathFile[] }) {
  return (
    <ul className="mt-1.5 flex flex-col gap-1">
      {files.map(({ path }, i) => (
        <li key={i} className="font-mono text-[12px] break-all text-soft">
          {path}
        </li>
      ))}
    </ul>
  )
}

export default function DuplicateFilesTool() {
  const [files, setFiles] = useState<PathFile[]>([])
  const [found, setFound] = useState<Found>()
  const [done, setDone] = useState(0)
  /** folders of a name that was there already */
  const [twice, setTwice] = useState<string[]>([])

  const add = (more: PathFile[]) => {
    setDone(0)
    const known = new Set(files.map(({ path }) => path))
    // two folders can have one name, such as a folder and its backup, so the second gets a number
    const roots = new Map<string, string>()
    for (const { path } of more) {
      const root = path.includes('/') ? path.slice(0, path.indexOf('/')) : undefined
      if (root === undefined || roots.has(root)) continue
      const taken = (name: string) => files.some((each) => each.path.startsWith(`${name}/`))
      let name = root
      for (let i = 2; taken(name); i++) name = `${root} (${i})`
      roots.set(root, name)
    }
    setTwice([...roots].filter(([root, name]) => root !== name).map(([root]) => root))
    const fresh = more.map((each) => {
      const slash = each.path.indexOf('/')
      let path =
        slash < 0 ? each.path : `${roots.get(each.path.slice(0, slash))!}${each.path.slice(slash)}`
      const own = path
      for (let i = 2; known.has(path); i++) path = `${own} (${i})`
      known.add(path)
      return { ...each, path }
    })
    setFiles([...files, ...fresh].slice(0, MOST_FILES))
  }

  useEffect(() => {
    if (files.length < 2) return
    const control = new AbortController()
    const { signal } = control
    const pair = files.length === 2 ? comparePair(files, signal) : undefined
    let last = 0
    const work = Promise.all([
      findSame(files, {
        signal,
        onProgress: (count, total) => {
          // a bar that moves is enough; one draw for each of thousands is not needed
          if (performance.now() - last < 100) return
          last = performance.now()
          setDone(count / total)
        },
      }),
      pair,
    ])
    work.then(
      ([groups, made]) => signal.aborted || setFound({ of: files, groups, pair: made }),
      () =>
        signal.aborted ||
        setFound({
          of: files,
          problem: 'One of the files could not be read. It may have been moved or changed.',
        }),
    )
    return () => control.abort()
  }, [files])

  const now = found?.of === files ? found : undefined
  const total = useMemo(() => files.reduce((sum, { file }) => sum + file.size, 0), [files])
  const largest = useMemo(
    () => [...files].sort((a, b) => b.file.size - a.file.size).slice(0, LARGEST),
    [files],
  )
  const kinds = useMemo(() => byEnding(files), [files])
  const empty = files.filter(({ file }) => !file.size)
  const groups = now?.groups ?? []
  const spare = spareBytes(groups)
  const { pair } = now ?? {}

  return (
    <LiveLayout
      meta={meta}
      settings={
        <FolderDrop onFiles={add} hint="A folder with all that is in it, or two files to compare" />
      }
      footnote="Compared in this tab. Nothing is changed or deleted."
      resultMeta={
        files.length ? (
          <button
            type="button"
            onClick={() => {
              setFiles([])
              setTwice([])
            }}
            className="reach text-local hover:text-foreground"
          >
            {plural(files.length, 'file')} · {formatBytes(total)} · clear
          </button>
        ) : undefined
      }
      below={
        files.length > 2 ? (
          <Panel label="C · What takes the room" tone="deep">
            <div className="grid grid-cols-1 gap-x-8 lg:grid-cols-2">
              <ValueRows
                label="The largest files"
                rows={largest.map(({ path, file }) => ({
                  label: formatBytes(file.size),
                  value: path,
                  plain: true,
                }))}
              />
              <ValueRows
                label="Kinds of files"
                rows={kinds.slice(0, LARGEST).map(({ ending, count, bytes }) => ({
                  label: ending ? `.${ending}` : 'No ending',
                  value: formatBytes(bytes),
                  note: `${plural(count, 'file')} · ${total ? Math.round((bytes / total) * 100) : 0}%`,
                  plain: true,
                }))}
              />
            </div>
          </Panel>
        ) : undefined
      }
    >
      {files.length >= MOST_FILES && (
        <Notes notes={[`Only the first ${MOST_FILES.toLocaleString('en')} files are looked at.`]} />
      )}
      {twice.length > 0 && (
        <Notes
          notes={[
            `There are now two folders called ${twice.join(', ')}; the later one is marked (2). If you added the same one again, clear the list, as every file is its own copy now.`,
          ]}
        />
      )}
      {files.length < 2 ? (
        <Hint>
          {files.length
            ? 'One file has nothing to be compared with. Add another.'
            : 'Add a folder or some files, and the ones that are the same show here.'}
        </Hint>
      ) : now?.problem ? (
        <Problem>{now.problem}</Problem>
      ) : !now ? (
        <div className="mt-3.5" role="status">
          <Progress value={done * 100} className="h-1.5 bg-line-soft" />
          <Hint>Comparing…</Hint>
        </div>
      ) : pair ? (
        pair.at === undefined ? (
          <p role="status" className="mt-3.5 font-sans text-[14px] text-local">
            {files[0].file.size
              ? `The two are exactly the same, all ${files[0].file.size.toLocaleString('en')} bytes.`
              : 'Both are empty.'}
          </p>
        ) : (
          <>
            <p role="status" className="mt-3.5 font-sans text-[14px] text-egress">
              {!files[0].file.size || !files[1].file.size
                ? 'One of the two is empty.'
                : pair.at === Math.min(files[0].file.size, files[1].file.size)
                  ? `The two are the same up to byte ${pair.at.toLocaleString('en')}, where the shorter one ends.`
                  : `The two are different. The first difference is at byte ${(pair.at + 1).toLocaleString('en')}.`}
            </p>
            {files.map(({ path, file }, i) => (
              <div key={i} className="mt-3">
                <p className="font-sans text-[12px] break-all text-soft">
                  {path} <span className="text-faint">· {formatBytes(file.size)}</span>
                </p>
                <pre className="mt-1 overflow-x-auto border border-line-soft bg-well p-3 font-mono text-[12px] leading-relaxed text-soft">
                  {hexLines(pair.around[i], 64) || 'It has ended before this place.'}
                </pre>
              </div>
            ))}
            <Hint>
              From byte {(pair.from + 1).toLocaleString('en')} on. For two texts, the Diff Checker
              shows every line that differs.
            </Hint>
          </>
        )
      ) : (
        <>
          <p
            role="status"
            className={`mt-3.5 font-sans text-[14px] ${groups.length ? 'text-foreground' : 'text-local'}`}
          >
            {groups.length
              ? `${formatBytes(spare)} could be saved by keeping one of each.`
              : 'No two of them are the same.'}
          </p>
          {empty.length > 0 && (
            <Notes notes={[`${plural(empty.length, 'file')} with nothing in it.`]} />
          )}
          {groups.length > 0 && (
            <>
              <ol className="mt-3 max-h-[560px] overflow-y-auto border border-line-soft">
                {groups.slice(0, SHOWN).map(({ size, files: same }, i) => (
                  <li key={i} className="border-b border-line-soft px-3 py-2.5 last:border-0">
                    <span className="font-sans text-[12.5px] text-foreground">
                      {same.length} times the same{' '}
                      <span className="text-faint">· {formatBytes(size)} each</span>
                    </span>
                    <FileNames files={same.slice(0, 50)} />
                    {same.length > 50 && <Hint>And {same.length - 50} more.</Hint>}
                  </li>
                ))}
              </ol>
              {groups.length > SHOWN && (
                <Hint>
                  The first {SHOWN} of {groups.length} are shown; the list has all.
                </Hint>
              )}
              <div className="mt-3">
                <SaveText text={`\ufeff${sameCsv(groups)}`} name="duplicates.csv" type="text/csv">
                  SAVE THE LIST
                </SaveText>
              </div>
            </>
          )}
        </>
      )}
    </LiveLayout>
  )
}

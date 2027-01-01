import { useMemo, useState } from 'react'
import { ArrowRightIcon } from '@phosphor-icons/react'
import { FolderDrop } from '@/components/console/FolderDrop'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, Notes, Problem } from '@/components/tool/LiveText'
import { NumberField } from '@/components/tool/NumberField'
import { SelectBox } from '@/components/tool/SelectBox'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TextField } from '@/components/tool/TextField'
import { Button } from '@/components/ui/button'
import { useFileJob } from '@/hooks/useFileJob'
import { saveFile } from '@/lib/download'
import { formatBytes, plural } from '@/lib/format'
import { numberIn } from '@/lib/numberIn'
import { renameAll, type NameCase, type NameOrder } from '@/ops/files/rename'
import { CREATE_LIMIT, createZip } from '@/ops/files/zip'
import { meta } from './meta'

const PARTS = [
  { part: '{name}', label: 'Old name' },
  { part: '{n}', label: 'Number' },
  { part: '{date}', label: 'Date' },
  { part: '{time}', label: 'Time' },
]
const MOST = 2000
const SHOWN = 300

export default function BatchRenameTool() {
  const [files, setFiles] = useState<File[]>([])
  const [cut, setCut] = useState(false)
  const [pattern, setPattern] = useState('photo-{n}')
  const [find, setFind] = useState('')
  const [replace, setReplace] = useState('')
  const [nameCase, setNameCase] = useState<NameCase>('same')
  const [lowerEnding, setLowerEnding] = useState(true)
  const [from, setFrom] = useState('1')
  const [digits, setDigits] = useState('3')
  const [order, setOrder] = useState<NameOrder>('name')
  const job = useFileJob()

  const total = useMemo(() => files.reduce((sum, file) => sum + file.size, 0), [files])
  const first = numberIn(from, 0, 1_000_000)
  const wide = numberIn(digits, 1, 8)
  const made = useMemo(
    () =>
      first === undefined || wide === undefined || !pattern.trim()
        ? undefined
        : renameAll(files, {
            pattern,
            find,
            replace,
            nameCase,
            lowerEnding,
            from: first,
            digits: wide,
            order,
          }),
    [files, pattern, find, replace, nameCase, lowerEnding, first, wide, order],
  )
  const fixed = made?.filter((each) => each.fixed).length ?? 0
  const tooBig = total > CREATE_LIMIT

  const save = () =>
    job.run(async (progress, signal) => {
      const named = made!.map(
        ({ file, name }) =>
          new File([file], name, { type: file.type, lastModified: file.lastModified }),
      )
      // photos and the like do not get smaller, so packing them only takes time
      const out = await createZip(named, {
        level: 'store',
        name: 'renamed',
        signal,
        onProgress: (part, label) => progress(part, 1, label),
      })
      saveFile(out.file, out.file.name)
      return [{ file: out.file, sourceName: plural(named.length, 'file'), sourceSize: total }]
    })

  return (
    <LiveLayout
      meta={meta}
      settings={
        <>
          <FolderDrop
            onFiles={(more) => {
              const all = [...files, ...more.map(({ file }) => file)]
              setCut(all.length > MOST)
              setFiles(all.slice(0, MOST))
            }}
            hint="The files that need new names"
          />
          <div className="flex flex-col gap-2">
            <TextField id="br-pattern" label="New name" value={pattern} onChange={setPattern} />
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-sans text-[12px] text-faint">Add:</span>
              {PARTS.map(({ part, label }) => (
                <Button
                  key={part}
                  variant="outline"
                  size="sm"
                  onClick={() => setPattern(`${pattern}${part}`)}
                  className="h-7 px-2 text-[12px]"
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <NumberField
              id="br-from"
              label="First number"
              value={from}
              onChange={setFrom}
              low={0}
              high={1_000_000}
            />
            <NumberField
              id="br-digits"
              label="Digits"
              value={digits}
              onChange={setDigits}
              low={1}
              high={8}
            />
          </div>
          <Field label="Count them by">
            <Segmented
              label="Count them by"
              value={order}
              onChange={setOrder}
              options={[
                { value: 'name', label: 'Name' },
                { value: 'date', label: 'Date' },
                { value: 'given', label: 'As added' },
              ]}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <TextField
              id="br-find"
              label="In the old name, replace"
              value={find}
              onChange={setFind}
            />
            <TextField
              id="br-replace"
              label="With"
              value={replace}
              onChange={setReplace}
              placeholder="nothing"
            />
          </div>
          <Field label="Capitals" htmlFor="br-case">
            <SelectBox
              id="br-case"
              value={nameCase}
              onChange={setNameCase}
              options={[
                { value: 'same', label: 'As they are' },
                { value: 'lower', label: 'all small' },
                { value: 'upper', label: 'ALL LARGE' },
                { value: 'title', label: 'Each Word' },
              ]}
            />
          </Field>
          <SwitchRow
            id="br-ending"
            label="Endings in small letters"
            checked={lowerEnding}
            onChange={setLowerEnding}
          />
        </>
      }
      footnote="Copied in this tab. Your own files stay as they are."
      resultLabel="B · New names"
      resultMeta={
        files.length ? (
          <button
            type="button"
            onClick={() => {
              setFiles([])
              setCut(false)
            }}
            className="reach text-local hover:text-foreground"
          >
            {plural(files.length, 'file')} · {formatBytes(total)} · clear
          </button>
        ) : undefined
      }
    >
      {!files.length ? (
        <Hint>Add some files, and their new names show here before anything is made.</Hint>
      ) : !made ? (
        <Problem>
          {pattern.trim() ? 'One of the numbers is not in its range.' : 'The new name is empty.'}
        </Problem>
      ) : (
        <>
          <Notes
            notes={[
              ...(cut ? [`Only the first ${MOST.toLocaleString('en')} files are taken.`] : []),
              ...(find && !pattern.includes('{name}')
                ? ['The old name is not part of the new one, so there is nothing to replace.']
                : []),
              ...(fixed
                ? [
                    `${plural(fixed, 'name')} had to be changed: two were the same, or a sign in it is not allowed.`,
                  ]
                : []),
            ]}
          />
          <ul className="mt-3.5 max-h-[520px] overflow-y-auto border border-line-soft">
            {made.slice(0, SHOWN).map(({ file, name }, i) => (
              <li
                key={i}
                className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 border-b border-line-soft px-3 py-1.5 font-mono text-[12px] last:border-0"
              >
                <span className="truncate text-faint" title={file.name}>
                  {file.name}
                </span>
                <ArrowRightIcon aria-label="becomes" className="text-dim" />
                <span className="truncate text-foreground" title={name}>
                  {name}
                </span>
              </li>
            ))}
          </ul>
          {made.length > SHOWN && (
            <Hint>And {(made.length - SHOWN).toLocaleString('en')} more.</Hint>
          )}
          {tooBig && (
            <Problem>Together they are over 2 GB, more than a ZIP made in a tab can hold.</Problem>
          )}
          {job.status === 'error' && <Problem>{job.error}</Problem>}
          <Button
            onClick={() => void save()}
            busy={job.status === 'running'}
            disabled={tooBig}
            className="mt-3.5 tracking-[0.12em]"
          >
            {job.status === 'running' ? `PACKING… ${Math.round(job.done * 100)}%` : 'SAVE AS A ZIP'}
          </Button>
        </>
      )}
    </LiveLayout>
  )
}

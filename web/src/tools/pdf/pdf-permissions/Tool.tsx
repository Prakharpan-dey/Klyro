import { useEffect, useState, type FormEvent } from 'react'
import { Field } from '@/components/console/Field'
import { Panel, ReadoutRow } from '@/components/console/Panel'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useStaleReset } from '@/components/tool/useStaleReset'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useFileJob } from '@/lib/useFileJob'
import {
  readPermissions,
  WrongPasswordError,
  type ModifyPermission,
  type PdfPermissions,
  type PermissionReport,
  passwordProblem,
} from '@/ops/pdf/qpdf'
import {
  changePermissions,
  MODIFY_LABELS,
  MODIFY_READOUT,
  PRINT_LABELS,
  sameLimits,
  type OpenChoice,
} from './change'
import { meta } from './meta'
import { PasswordField } from './PasswordField'

const MIN_LENGTH = 4

interface Draft {
  /** the file all of this is about */
  file?: File
  /** absent until the limits could be read */
  report?: PermissionReport
  /** a password is needed before anything can be read */
  locked: boolean
  error?: string
  /** what the limits were read with */
  readWith: string
  limits: PdfPermissions
  currentOwner: string
  newOwner: string
  repeatOwner: string
  open: OpenChoice
  openPassword: string
  repeatOpen: string
}

const BLANK: Draft = {
  locked: false,
  readWith: '',
  limits: { print: 'full', copy: true, modify: 'all' },
  currentOwner: '',
  newOwner: '',
  repeatOwner: '',
  open: 'none',
  openPassword: '',
  repeatOpen: '',
}

function draftFrom(file: File, report: PermissionReport, readWith: string): Draft {
  const { print, copy, modify } = report
  return {
    ...BLANK,
    file,
    report,
    readWith,
    limits: { print, copy, modify },
    open: report.needsOpenPassword ? 'keep' : 'none',
  }
}

const messageOf = (err: unknown) => (err instanceof Error ? err.message : 'Unreadable PDF')

/** What is wrong with a password being chosen; nothing while it is still empty. */
function choiceProblem(password: string, repeat: string): string | undefined {
  if (!password) return undefined
  if (password.length < MIN_LENGTH) return `Use at least ${MIN_LENGTH} characters`
  return (
    passwordProblem(password) ??
    (repeat && repeat !== password ? 'The two do not match' : undefined)
  )
}

/** The first thing standing in the way of the run button, in words. */
function whyNot(draft: Draft, report: PermissionReport): string | undefined {
  const { limits, open, openPassword, newOwner } = draft
  const owner = newOwner || (report.isOwner ? draft.readWith : draft.currentOwner)
  const kept = report.isOwner ? openPassword : draft.readWith
  const opens = open === 'none' ? '' : open === 'new' ? openPassword : kept

  if (report.encrypted && !report.isOwner && !draft.currentOwner) {
    return 'Type the current owner password to change this file'
  }
  const untouched = open === (report.needsOpenPassword ? 'keep' : 'none') && !newOwner
  if (report.encrypted && untouched && sameLimits(limits, report)) return 'Nothing is changed yet'
  if (!report.encrypted && open === 'none' && sameLimits(limits, report)) {
    return 'Turn off at least one thing first'
  }
  if (open === 'keep' && !kept) return 'Type the open password again to keep it'
  if (open === 'new') {
    if (!openPassword) return 'Choose the password to open the file'
    if (choiceProblem(openPassword, draft.repeatOpen)) return 'Check the new open password'
    if (draft.repeatOpen !== openPassword) return 'Repeat the new open password'
  }
  if (!owner) return 'Choose an owner password'
  if (newOwner) {
    if (choiceProblem(newOwner, draft.repeatOwner)) return 'Check the new owner password'
    if (draft.repeatOwner !== newOwner) return 'Repeat the new owner password'
  }
  if (opens && opens === owner) {
    return 'The owner password must differ from the one that opens the file'
  }
  return undefined
}

function Unlock({ onUnlock }: { onUnlock: (password: string) => Promise<string | undefined> }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [refused, setRefused] = useState<string>()

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!password || busy) return
    setBusy(true)
    setRefused(await onUnlock(password))
    setBusy(false)
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <PasswordField
        label="Password to open"
        value={password}
        onChange={(value) => {
          setPassword(value)
          setRefused(undefined)
        }}
        problem={refused}
        hint="This PDF needs a password before its limits can be read. The owner password works too."
      />
      <Button type="submit" variant="outline" disabled={!password || busy} className="self-start">
        {busy ? 'Reading…' : 'Read the limits'}
      </Button>
    </form>
  )
}

export default function PermissionsTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [stored, setDraft] = useState<Draft>(BLANK)
  const file = files.list[0]

  useEffect(() => {
    if (!file) return
    let live = true
    readPermissions(file)
      .then((report) => live && setDraft(draftFrom(file, report, '')))
      .catch((err) => {
        if (!live) return
        const locked = err instanceof WrongPasswordError
        setDraft({ ...BLANK, file, locked, error: locked ? undefined : messageOf(err) })
      })
    return () => {
      live = false
      // passwords typed for one file are not kept around for the next
      setDraft(BLANK)
    }
  }, [file])

  const draft = file && stored.file === file ? stored : BLANK
  const { report, limits } = draft
  const patch = (changes: Partial<Draft>) => setDraft((d) => ({ ...d, ...changes }))
  const setLimits = (changes: Partial<PdfPermissions>) =>
    patch({ limits: { ...limits, ...changes } })

  const unlock = async (password: string): Promise<string | undefined> => {
    try {
      const found = await readPermissions(file, password)
      // the file may have been swapped while this one was being read
      setDraft((d) => (d.file === file ? draftFrom(file, found, password) : d))
      return undefined
    } catch (err) {
      return messageOf(err)
    }
  }

  useStaleReset(job, [limits, draft.open, draft.openPassword, draft.newOwner])

  const blocked = report && whyNot(draft, report)
  const run = () =>
    job.run(async (progress) => {
      progress(0, 1, file.name)
      const out = await changePermissions(file, draft)
      progress(1, 1, 'Done')
      return [out]
    })

  const workbench = file ? (
    <Panel
      label="C · Limits now"
      tone="deep"
      meta={
        draft.error ? undefined : report ? (
          <span className={report.encrypted ? 'text-egress' : 'text-local'}>
            {!report.encrypted
              ? 'Not locked'
              : report.needsOpenPassword
                ? 'Opens with a password'
                : 'Limits only'}
          </span>
        ) : (
          <span className="text-dim">{draft.locked ? 'Locked' : 'Reading…'}</span>
        )
      }
    >
      {draft.error && (
        <p role="alert" className="mt-3.5 font-sans text-[12.5px] text-destructive">
          {draft.error}
        </p>
      )}
      {draft.locked && (
        <p className="mt-3.5 font-sans text-[12.5px] text-faint">
          Type the password above to see the limits.
        </p>
      )}
      {report && (
        <>
          <div className="mt-3.5 readout leading-[1.9] text-faint">
            <ReadoutRow label="Printing" value={PRINT_LABELS[report.print]} />
            <ReadoutRow
              label="Copying text and pictures"
              value={report.copy ? 'Allowed' : 'Not allowed'}
            />
            <ReadoutRow label="Editing" value={MODIFY_READOUT[report.modify]} />
            <ReadoutRow
              label="Password to open"
              value={report.needsOpenPassword ? 'Yes' : 'None'}
            />
          </div>
          {report.encrypted && (
            <p className="mt-3 font-sans text-[12px] leading-relaxed text-faint">
              {report.isOwner
                ? 'You gave the owner password, so these limits can be changed.'
                : 'Changing these limits needs the owner password, chosen by whoever set them.'}
            </p>
          )}
        </>
      )}
    </Panel>
  ) : undefined

  const settings = (
    <>
      {draft.locked && <Unlock onUnlock={unlock} />}

      {report && (
        <>
          {report.encrypted && !report.isOwner && (
            <PasswordField
              label="Current owner password"
              value={draft.currentOwner}
              onChange={(currentOwner) => patch({ currentOwner })}
              hint="Needed to change anything. Without it the limits stay as they are."
            />
          )}

          <Field label="Printing">
            <Segmented
              label="Printing"
              value={limits.print}
              onChange={(print) => setLimits({ print })}
              options={[
                { value: 'none', label: 'No' },
                { value: 'low', label: 'Low quality' },
                { value: 'full', label: 'Yes' },
              ]}
            />
          </Field>

          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="perm-copy" className="font-sans text-[12.5px] text-soft">
              Allow copying text and pictures
            </Label>
            <Switch
              id="perm-copy"
              checked={limits.copy}
              onCheckedChange={(copy) => setLimits({ copy })}
            />
          </div>

          <Field label="Editing" htmlFor="perm-modify">
            <select
              id="perm-modify"
              value={limits.modify}
              onChange={(e) => setLimits({ modify: e.target.value as ModifyPermission })}
              className="h-9 w-full border border-input bg-card px-2 text-xs text-foreground outline-none focus-visible:border-ring"
            >
              {(Object.keys(MODIFY_LABELS) as ModifyPermission[]).map((level) => (
                <option key={level} value={level}>
                  {MODIFY_LABELS[level]}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Password to open the new file">
            <Segmented
              label="Password to open the new file"
              value={draft.open}
              onChange={(open) => patch({ open, openPassword: '', repeatOpen: '' })}
              options={[
                ...(report.needsOpenPassword ? [{ value: 'keep' as const, label: 'Keep' }] : []),
                { value: 'new', label: report.needsOpenPassword ? 'Change' : 'Set one' },
                { value: 'none', label: report.needsOpenPassword ? 'Remove' : 'None' },
              ]}
            />
            {draft.open === 'none' && (
              <p
                className={`font-sans text-[12px] leading-relaxed ${report.needsOpenPassword ? 'text-egress' : 'text-faint'}`}
              >
                Anyone will be able to open the new file.
              </p>
            )}
          </Field>
          {draft.open === 'keep' && report.isOwner && (
            <PasswordField
              label="Current open password"
              value={draft.openPassword}
              onChange={(openPassword) => patch({ openPassword })}
              hint="You gave the owner password. The open password is written again, so type it to keep it."
            />
          )}
          {draft.open === 'new' && (
            <>
              <PasswordField
                fresh
                label="New open password"
                value={draft.openPassword}
                onChange={(openPassword) => patch({ openPassword })}
                problem={choiceProblem(draft.openPassword, draft.repeatOpen)}
              />
              <PasswordField
                fresh
                label="Repeat open password"
                value={draft.repeatOpen}
                onChange={(repeatOpen) => patch({ repeatOpen })}
              />
            </>
          )}

          <PasswordField
            fresh
            label={report.encrypted ? 'New owner password' : 'Owner password'}
            value={draft.newOwner}
            onChange={(newOwner) => patch({ newOwner })}
            problem={choiceProblem(draft.newOwner, draft.repeatOwner)}
            hint={
              report.encrypted
                ? 'Leave empty to keep the current one.'
                : 'Needed to change these limits later.'
            }
          />
          {draft.newOwner && (
            <PasswordField
              fresh
              label="Repeat owner password"
              value={draft.repeatOwner}
              onChange={(repeatOwner) => patch({ repeatOwner })}
            />
          )}
        </>
      )}

      <p className="font-sans text-[12px] leading-relaxed text-faint">
        These limits are requests, and some readers ignore them. The password to open is the real
        protection.
      </p>
      {blocked && (
        <p role="status" className="font-sans text-[12px] text-egress">
          {blocked}
        </p>
      )}
    </>
  )

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      workbench={workbench}
      runLabel="CHANGE PERMISSIONS"
      onRun={run}
      canRun={Boolean(report) && !blocked}
      footnote="Passwords stay in this tab and are never sent or saved"
      settings={settings}
    />
  )
}

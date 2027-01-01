import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/hooks/useToolFiles'
import { Input } from '@/components/ui/input'
import { formatBytes } from '@/lib/format'
import { useFileJob } from '@/hooks/useFileJob'
import { cn } from '@/lib/utils'
import { eachFile } from '@/ops/batch'
import { CRYPT_LIMIT, encryptFile, passwordStrength } from '@/ops/files/crypt'
import { meta } from './meta'

const STRENGTH_TONE = ['text-destructive', 'text-egress', 'text-soft', 'text-local']

export default function FileEncryptTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')

  const strength = passwordStrength(password)
  const mismatch = Boolean(confirm) && password !== confirm
  const tooBig = files.list.filter((f) => f.size > CRYPT_LIMIT)
  const ready = password.length >= 4 && password === confirm && !tooBig.length

  const run = () =>
    job.run(async (progress, signal) => {
      const n = files.list.length
      const out = await eachFile(
        files.list,
        async (file, i) => {
          const sealed = await encryptFile(file, file.name, password, {
            signal,
            onProgress: (f, label) => progress(n === 1 ? f : i + f, n, `${file.name} · ${label}`),
          })
          return { file: sealed, sourceName: file.name, sourceSize: file.size }
        },
        signal,
      )
      progress(n, n, 'Done')
      return out
    })

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      runLabel="ENCRYPT"
      onRun={run}
      canRun={ready}
      cancellable
      intakeHint="Any file; each one is locked on its own"
      footnote={
        tooBig.length
          ? `${tooBig[0].name} is ${formatBytes(tooBig[0].size)}. Files up to 1 GB can be encrypted here.`
          : 'AES-256-GCM. The password stays in this tab and is never sent anywhere.'
      }
      settings={
        <>
          <Field label="Password" htmlFor="fenc-pw">
            <Input
              id="fenc-pw"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-10 text-sm"
            />
            {password && (
              <div className="flex items-center gap-2">
                <div className="flex gap-1" aria-hidden>
                  {[0, 1, 2, 3].map((i) => (
                    <span
                      key={i}
                      className={cn(
                        'h-1 w-6',
                        i <= strength.score ? 'bg-current' : 'bg-line-soft',
                        STRENGTH_TONE[strength.score],
                      )}
                    />
                  ))}
                </div>
                <p className={cn('readout normal-case', STRENGTH_TONE[strength.score])}>
                  {strength.label}
                </p>
              </div>
            )}
          </Field>

          <Field label="Repeat password" htmlFor="fenc-pw2">
            <Input
              id="fenc-pw2"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              aria-invalid={mismatch}
              className="h-10 text-sm"
            />
            {mismatch && (
              <p className="font-sans text-[12.5px] leading-relaxed text-destructive">
                The passwords do not match
              </p>
            )}
            {!mismatch && password.length > 0 && password.length < 4 && (
              <p className="font-sans text-[12.5px] leading-relaxed text-egress">
                Use at least four characters
              </p>
            )}
          </Field>

          <p className="font-sans text-[12px] leading-relaxed text-faint">
            Each file comes out as name.klyro and opens again with Klyro&apos;s decrypt tool. Send
            the password some other way than the file. There is no reset: lose the password and the
            file stays locked.
          </p>
        </>
      }
    />
  )
}

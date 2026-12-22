import { useEffect, useState } from 'react'
import { Field } from '@/components/console/Field'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { Input } from '@/components/ui/input'
import { useFileJob } from '@/lib/useFileJob'
import { eachFile } from '@/ops/batch'
import { decryptFile, isKlyroFile, NotKlyroFileError } from '@/ops/files/crypt'
import { meta } from './meta'

export default function FileDecryptTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [password, setPassword] = useState('')
  // which staged files are not ours, checked from their first six bytes
  const [foreign, setForeign] = useState<{ list: File[]; names: string[] }>({ list: [], names: [] })

  useEffect(() => {
    let cancelled = false
    const list = files.list
    Promise.all(list.map(isKlyroFile)).then((ours) => {
      if (!cancelled)
        setForeign({ list, names: list.filter((_, i) => !ours[i]).map((f) => f.name) })
    })
    return () => {
      cancelled = true
    }
  }, [files.list])

  const notOurs = foreign.list === files.list ? foreign.names : []

  const run = () =>
    job.run(async (progress, signal) => {
      const n = files.list.length
      const out = await eachFile(
        files.list,
        async (file, i) => {
          const opened = await decryptFile(file, file.name, password, {
            signal,
            onProgress: (f, label) => progress(n === 1 ? f : i + f, n, `${file.name} · ${label}`),
          })
          return { file: opened, sourceName: file.name, sourceSize: file.size }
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
      runLabel="DECRYPT"
      onRun={run}
      canRun={password.length > 0 && !notOurs.length}
      cancellable
      intakeHint=".klyro files from the encrypt tool"
      footnote={
        notOurs.length ? (
          <span className="text-destructive">{new NotKlyroFileError(notOurs[0]).message}</span>
        ) : (
          'Decrypted in this tab. The password is never sent anywhere.'
        )
      }
      settings={
        <>
          <Field label="Password" htmlFor="fdec-pw">
            <Input
              id="fdec-pw"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && password && files.list.length && !notOurs.length) run()
              }}
              className="h-10 text-sm"
            />
          </Field>

          <p className="font-sans text-[12px] leading-relaxed text-faint">
            The original name comes back with the file, even if the .klyro was renamed. Several
            files are opened with the same password, so stage only the ones that share it.
          </p>
        </>
      }
    />
  )
}

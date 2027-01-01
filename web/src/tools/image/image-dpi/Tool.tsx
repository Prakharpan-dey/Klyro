import { useEffect, useRef, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/hooks/useToolFiles'
import { Input } from '@/components/ui/input'
import { useFileJob } from '@/hooks/useFileJob'
import { describeDpi, MAX_DPI, readFileDpi, setFilesDpi } from '@/ops/image/formats/dpi'
import { meta } from './meta'

const PRESETS = ['72', '96', '150', '300', '600'] as const
type Choice = (typeof PRESETS)[number] | 'custom'

const PRINT_CM = (px: number, dpi: number) => ((px / dpi) * 2.54).toFixed(1)

export default function ImageDpiTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [choice, setChoice] = useState<Choice>('300')
  const [custom, setCustom] = useState('240')
  const [current, setCurrent] = useState<Map<File, string>>(new Map())

  const asked = useRef(new Set<File>())

  useEffect(() => {
    for (const file of files.list) {
      if (asked.current.has(file)) continue
      asked.current.add(file)
      readFileDpi(file)
        .then((r) => describeDpi(r))
        .catch(() => 'not a readable JPEG or PNG')
        .then((text) => setCurrent((m) => new Map(m).set(file, text)))
    }
  }, [files.list])

  const raw = choice === 'custom' ? Number(custom) : Number(choice)
  const valid = Number.isInteger(raw) && raw >= 1 && raw <= MAX_DPI
  const dpi = valid ? raw : 0

  const run = () => job.run((progress) => setFilesDpi(files.list, dpi, progress))

  // what the setting means on paper, for the first picture whose size is known
  const sized = files.files.find((f) => f.meta?.width && f.meta?.height)
  const paper =
    sized && dpi
      ? `${sized.meta!.width}×${sized.meta!.height} px at ${dpi} dpi prints at ${PRINT_CM(sized.meta!.width!, dpi)} × ${PRINT_CM(sized.meta!.height!, dpi)} cm.`
      : null

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      runLabel={valid ? `SET ${dpi} DPI` : 'SET DPI'}
      onRun={run}
      canRun={valid}
      intakeHint="JPEG and PNG files, as many as you like"
      footnote="Only the resolution tag is rewritten; every pixel stays the same"
      settings={
        <>
          <Field label="DPI">
            <Segmented
              label="DPI"
              value={choice}
              onChange={setChoice}
              options={[
                ...PRESETS.map((p) => ({ value: p, label: p })),
                { value: 'custom' as const, label: 'Other' },
              ]}
            />
          </Field>
          {choice === 'custom' && (
            <Field label="Custom DPI" htmlFor="dpi-custom" aside={`1–${MAX_DPI}`}>
              <Input
                id="dpi-custom"
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_DPI}
                step={1}
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                aria-invalid={!valid}
                className="h-10 text-sm"
              />
              {!valid && (
                <p
                  role="alert"
                  className="font-sans text-[12.5px] leading-relaxed text-destructive"
                >
                  Enter a whole number from 1 to {MAX_DPI}.
                </p>
              )}
            </Field>
          )}

          {files.list.length > 0 && (
            <Field label="Set now">
              <ul className="flex flex-col gap-px border border-line-soft bg-line-soft">
                {files.list.map((f, i) => (
                  <li
                    key={`${f.name}-${i}`}
                    className="flex items-baseline justify-between gap-3 bg-well px-3 py-1.5"
                  >
                    <span className="truncate font-sans text-[12px] text-soft" title={f.name}>
                      {f.name}
                    </span>
                    <span className="readout shrink-0 text-dim normal-case">
                      {current.get(f) ?? '…'}
                    </span>
                  </li>
                ))}
              </ul>
            </Field>
          )}

          <p className="font-sans text-[12px] leading-relaxed text-faint">
            {paper && <span className="text-soft">{paper} </span>}
            Use 300 for print shops and most forms, 600 for line art and scans of text. A higher
            number prints the same pixels smaller; it does not add detail.
          </p>
        </>
      }
    />
  )
}

import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useFileJob } from '@/hooks/useFileJob'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { eachFile } from '@/ops/batch'
import { runPptxToPdf } from '@/ops/office/runSlides'
import { meta } from './meta'

const SIDES = { small: 1280, usual: 2000, print: 3200 }

export default function PptxToPdfTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [quality, setQuality] = useState<keyof typeof SIDES>('usual')
  const [hidden, setHidden] = useState(false)
  useStaleReset(job, [quality, hidden])

  const run = () =>
    job.run((progress, signal) =>
      eachFile(
        files.list,
        (file) => runPptxToPdf(file, { side: SIDES[quality], hidden }, progress, signal),
        signal,
      ),
    )

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      cancellable
      compareSizes={false}
      runLabel="MAKE PDF"
      onRun={run}
      intakeHint="Slides saved as .pptx"
      footnote="Drawn in this tab. Nothing is uploaded."
      settings={
        <>
          <Field label="Quality">
            <Segmented
              label="Quality"
              value={quality}
              onChange={setQuality}
              options={[
                { value: 'small', label: 'Small file' },
                { value: 'usual', label: 'Screen' },
                { value: 'print', label: 'Print' },
              ]}
            />
          </Field>
          <SwitchRow
            id="pp-hidden"
            label="Hidden slides too"
            checked={hidden}
            onChange={setHidden}
          />
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            Charts, SmartArt and animations are not drawn. Where slides have to look exactly as in
            PowerPoint, save them as PDF there.
          </p>
        </>
      }
    />
  )
}

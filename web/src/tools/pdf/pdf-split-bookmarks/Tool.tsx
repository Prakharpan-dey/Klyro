import { useState } from 'react'
import { Link } from 'react-router'
import { Field } from '@/components/console/Field'
import { Panel } from '@/components/console/Panel'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { useFileJob } from '@/hooks/useFileJob'
import { baseName } from '@/ops/names'
import {
  planSections,
  readBookmarks,
  sectionNames,
  splitByOutline,
  type SplitLevel,
} from '@/ops/pdf/pages/splitOutline'
import { ReadProblem } from '@/components/tool/ReadProblem'
import { useFileRead } from '@/hooks/useFileRead'
import { meta } from './meta'

export default function SplitBookmarksTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [level, setLevel] = useState<SplitLevel>(1)
  useStaleReset(job, [level])
  const file = files.list[0]
  const read = useFileRead(files.list, readBookmarks).get(file)

  const outline = read?.value
  const sections = outline ? planSections(outline.tree, outline.pages, level) : []
  const names = sectionNames(sections)
  const nested = outline?.tree.some((node) => node.children.length > 0)

  const run = () => job.run((progress) => splitByOutline(file, level, progress))

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      runLabel="SPLIT"
      onRun={run}
      canRun={sections.length > 1}
      zipName={file ? `${baseName(file.name)}-sections.zip` : undefined}
      footnote={
        outline && sections.length > 1
          ? `${outline.pages} pages in · ${sections.length} files out`
          : undefined
      }
      workbench={
        sections.length ? (
          <Panel
            label="C · Planned files"
            meta={<span className="text-dim">{sections.length}</span>}
          >
            <ol className="mt-3.5 flex max-h-[420px] flex-col gap-px overflow-y-auto border border-line-soft bg-line-soft">
              {sections.map((s, i) => (
                <li
                  key={s.start}
                  className="flex items-baseline justify-between gap-4 bg-well px-3 py-2"
                >
                  <span className="min-w-0 font-sans text-[12.5px] break-words text-foreground">
                    {names[i]}
                  </span>
                  <span className="readout shrink-0 text-dim">
                    {s.start === s.end ? `p ${s.start + 1}` : `pp ${s.start + 1}-${s.end + 1}`}
                  </span>
                </li>
              ))}
            </ol>
          </Panel>
        ) : undefined
      }
      settings={
        <>
          <Field label="Cut at">
            <Segmented
              label="Bookmark level to cut at"
              value={String(level) as '1' | '2'}
              onChange={(v) => setLevel(v === '1' ? 1 : 2)}
              options={[
                { value: '1', label: 'Top level' },
                { value: '2', label: 'Second level' },
              ]}
            />
          </Field>

          {file && !read && (
            <p className="font-sans text-[12.5px] leading-relaxed text-faint">Reading bookmarks…</p>
          )}
          {read?.error && <ReadProblem error={read.error} />}
          {outline && !sections.length && (
            <p role="alert" className="font-sans text-[12.5px] leading-relaxed text-egress">
              {outline.tree.length
                ? 'None of the bookmarks in this PDF open a page.'
                : 'This PDF has no bookmarks.'}{' '}
              Use{' '}
              <Link to="/tools/pdf-split" className="text-foreground underline underline-offset-4">
                Split
              </Link>{' '}
              to cut it by page numbers instead.
            </p>
          )}
          {sections.length === 1 && (
            <p role="status" className="font-sans text-[12.5px] leading-relaxed text-egress">
              Cutting here gives a single file with every page, so there is nothing to split.
              {level === 1 && nested && ' Try the second level.'}
            </p>
          )}
          {level === 2 && sections.length > 0 && !nested && (
            <p role="status" className="font-sans text-[12px] leading-relaxed text-egress">
              This PDF has no second-level bookmarks, so the result is the same as the top level.
            </p>
          )}
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            Each file runs to the page before the next bookmark. Bookmarks that start on the same
            page share one file.
          </p>
        </>
      }
    />
  )
}

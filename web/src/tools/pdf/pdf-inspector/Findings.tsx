import { useState, type ReactNode } from 'react'
import { Panel, ReadoutRow } from '@/components/console/Panel'
import { CopyButton } from '@/components/tool/CopyButton'
import { Button } from '@/components/ui/button'
import { formatBytes } from '@/lib/format'
import { cn } from '@/lib/utils'
import {
  describeBox,
  describeFont,
  describeImage,
  describePages,
  describeSize,
  inspectionToText,
  sharePercent,
  SPACE_LABELS,
  type PdfInspection,
  type SpaceCategory,
} from '@/ops/pdf/inspect/inspector'

const SWATCH: Record<SpaceCategory, string> = {
  images: 'bg-primary',
  fonts: 'bg-local',
  content: 'bg-egress',
  attachments: 'bg-foreground',
  other: 'bg-dim',
}

/** rows shown before the rest is asked for; a scanned book has thousands */
const FIRST_ROWS = 50

function Section({
  title,
  count,
  children,
}: {
  title: string
  count?: number
  children: ReactNode
}) {
  return (
    <section className="mt-5">
      <h2 className="label">
        {title}
        {count !== undefined && ` · ${count}`}
      </h2>
      <div className="mt-2">{children}</div>
    </section>
  )
}

/** Name on the left, what is known about it below, pages on the right. */
function Rows({
  rows,
  empty,
}: {
  rows: { name: string; detail: string; pages: string }[]
  empty: string
}) {
  const [all, setAll] = useState(false)
  if (!rows.length) return <p className="font-sans text-[12.5px] text-faint">{empty}</p>
  const shown = all ? rows : rows.slice(0, FIRST_ROWS)
  return (
    <>
      <ul className="flex flex-col gap-px border border-line-soft bg-line-soft">
        {shown.map((row, i) => (
          <li
            key={i}
            className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 bg-well px-3 py-[9px]"
          >
            <div className="min-w-0 font-sans">
              <div className="text-[12.5px] break-words text-foreground">{row.name}</div>
              <div className="text-[11.5px] leading-snug text-faint">{row.detail}</div>
            </div>
            <div className="readout text-[10px] break-words text-dim">{row.pages}</div>
          </li>
        ))}
      </ul>
      {shown.length < rows.length && (
        <Button variant="outline" size="sm" className="mt-2" onClick={() => setAll(true)}>
          Show all {rows.length}
        </Button>
      )}
    </>
  )
}

export function Findings({ report }: { report: PdfInspection }) {
  const yesNo = (value: boolean) => (value ? 'Yes' : 'No')
  return (
    <Panel
      label="C · Findings"
      tone="deep"
      meta={
        <CopyButton value={inspectionToText(report)} label="the report">
          Copy report
        </CopyButton>
      }
    >
      <div className="mt-3.5 grid grid-cols-1 gap-x-10 readout leading-[1.9] text-faint md:grid-cols-2">
        <div>
          <ReadoutRow label="PDF version" value={report.version} />
          <ReadoutRow label="File size" value={formatBytes(report.size)} />
          <ReadoutRow label="Pages" value={report.pageCount} />
          <ReadoutRow label="Tagged" value={yesNo(report.tagged)} />
          <ReadoutRow label="Web-optimised" value={yesNo(report.webOptimised)} />
        </div>
        <div>
          <ReadoutRow label="Bookmarks" value={report.bookmarks} />
          <ReadoutRow label="Links" value={report.links} />
          <ReadoutRow label="Attachments" value={report.attachments} />
          <ReadoutRow label="Form fields" value={report.formFields} />
          <ReadoutRow label="Signatures" value={report.signatures} />
        </div>
      </div>

      <Section title="What takes up the space">
        <div className="flex h-3 w-full gap-px" aria-hidden>
          {report.space
            .filter((part) => part.bytes > 0)
            .map((part) => (
              <div
                key={part.category}
                className={SWATCH[part.category]}
                style={{ flexGrow: part.bytes, flexBasis: 0 }}
              />
            ))}
        </div>
        <div className="mt-2 readout leading-[1.9] text-faint">
          {report.space.map((part) => (
            <div key={part.category} className="flex items-center gap-2">
              <span className={cn('size-[7px] shrink-0', SWATCH[part.category])} aria-hidden />
              <ReadoutRowWide
                label={SPACE_LABELS[part.category]}
                value={`${formatBytes(part.bytes)} · ${sharePercent(part.bytes, report.size)}`}
              />
            </div>
          ))}
        </div>
      </Section>

      <Section title="Page sizes" count={report.pageGroups.length}>
        <Rows
          empty="No pages"
          rows={report.pageGroups.map((group) => ({
            name: `${describeSize(group)}${group.rotation ? ` · turned ${group.rotation}°` : ''}`,
            detail: group.boxes.map(({ name, box }) => `${name} ${describeBox(box)}`).join(' · '),
            pages: describePages(group.pages),
          }))}
        />
      </Section>

      <Section title="Fonts" count={report.fonts.length}>
        <Rows
          empty="No fonts. The pages may be scans, or their text was turned into shapes."
          rows={report.fonts.map((font) => ({
            name: font.name,
            detail: describeFont(font),
            pages: describePages(font.pages),
          }))}
        />
      </Section>

      <Section title="Images" count={report.images.length}>
        <Rows
          empty="No images"
          rows={report.images.map((image) => ({
            name: `${image.width} × ${image.height} px`,
            detail: describeImage(image),
            pages: describePages(image.pages),
          }))}
        />
        {report.strayImages > 0 && (
          <p className="mt-2 font-sans text-[12px] text-faint">
            {report.strayImages} more stored in the file but not listed on any page.
          </p>
        )}
      </Section>

      <p className="mt-4 max-w-[70ch] font-sans text-[12px] leading-relaxed text-faint">
        Pages are those that list the font or image. Some programs list more than a page really
        uses.
      </p>
    </Panel>
  )
}

function ReadoutRowWide({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 flex-1">
      <ReadoutRow label={label} value={value} />
    </div>
  )
}

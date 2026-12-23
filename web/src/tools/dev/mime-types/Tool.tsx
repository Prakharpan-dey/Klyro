import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { CopyButton } from '@/components/tool/CopyButton'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint } from '@/components/tool/LiveText'
import { Input } from '@/components/ui/input'
import { findMime } from '@/ops/dev/web/mimeTypes'
import { meta } from './meta'

export default function MimeTypesTool() {
  const [query, setQuery] = useState('')
  const found = useMemo(() => findMime(query), [query])

  return (
    <LiveLayout
      meta={meta}
      stacked
      settings={
        <Field label="Search" htmlFor="mt-search">
          <Input
            id="mt-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="docx, report.pdf, image/webp or archive"
            spellCheck={false}
            autoCapitalize="off"
            className="h-10 max-w-md text-sm"
          />
        </Field>
      }
      resultLabel="B · Types"
      resultMeta={
        <span role="status" className="text-dim">
          {found.length}
        </span>
      }
      footnote="The list is part of this page"
    >
      {!found.length ? (
        <Hint>
          Not on the list. A server sends application/octet-stream for a file it does not know, and
          the browser downloads it.
        </Hint>
      ) : (
        <ul className="mt-3.5 border border-line-soft">
          {found.map(({ type, endings, name, also }) => (
            <li
              key={type}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 border-b border-line-soft px-3 py-2 last:border-0 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
            >
              <span className="min-w-0 font-mono text-[12.5px] break-words text-foreground">
                {type}
                {also && (
                  <span className="block text-[11px] text-faint">
                    also {also.replaceAll(' ', ', ')}
                  </span>
                )}
              </span>
              <span className="row-span-3 md:order-last md:row-span-1">
                <CopyButton value={type} label={type} />
              </span>
              <span className="font-mono text-[12px] text-soft">
                {endings.map((ending) => `.${ending}`).join(' ') || 'no ending'}
              </span>
              <span className="font-sans text-[12.5px] text-dim">{name}</span>
            </li>
          ))}
        </ul>
      )}
    </LiveLayout>
  )
}

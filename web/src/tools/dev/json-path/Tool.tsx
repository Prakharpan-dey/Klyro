import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { TextToolLayout } from '@/components/tool/TextToolLayout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { attempt } from '@/lib/attempt'
import { parsePath } from '@/ops/dev/test/jsonPath'
import { meta } from './meta'

const EXAMPLES = [
  { path: '$..name', what: 'Every name, at any depth' },
  { path: '$.items[0]', what: 'The first item' },
  { path: '$.items[-1:]', what: 'The last item' },
  { path: '$.items[?@.price < 10].name', what: 'Names of the cheap ones' },
  { path: "$.items[?search(@.name, 'P')]", what: 'Names with a P in them' },
  { path: '$.items[?@.tags]', what: 'Items that have tags' },
]

export default function JsonPathTool() {
  const [path, setPath] = useState('$..name')
  const [show, setShow] = useState<'values' | 'paths'>('values')
  const { problem } = attempt(() => parsePath(path.trim()))

  return (
    <TextToolLayout
      meta={meta}
      job="jsonPath"
      options={problem ? undefined : { path, paths: show === 'paths' }}
      problem={problem}
      pastedName="pasted.json"
      pasteLabel="Or paste the JSON"
      placeholder={
        '{"items": [\n  {"name": "Pen", "price": 4},\n  {"name": "Bag", "price": 40, "tags": ["new"]}\n]}'
      }
      intakeHint="A .json or .jsonl file. Or paste the JSON instead."
      empty="Add a file or paste some JSON, and what the path finds shows here."
      runLabel="SAVE WHAT IT FINDS"
      before={
        <Field label="Path" htmlFor="jp-path">
          <Input
            id="jp-path"
            value={path}
            onChange={(e) => setPath(e.target.value)}
            spellCheck={false}
            autoCapitalize="off"
            aria-invalid={Boolean(problem)}
            aria-describedby={problem ? 'jp-problem' : undefined}
            className="h-10 font-mono text-sm"
          />
          {problem && (
            <p id="jp-problem" className="font-sans text-[12px] text-destructive">
              {problem}
            </p>
          )}
        </Field>
      }
      after={
        <>
          <Field label="Show">
            <Segmented
              label="Show"
              value={show}
              onChange={setShow}
              options={[
                { value: 'values', label: 'What it finds' },
                { value: 'paths', label: 'Where it is' },
              ]}
            />
          </Field>
          <Field label="Examples">
            <ul className="flex flex-col gap-1">
              {EXAMPLES.map((each) => (
                <li key={each.path} className="flex flex-wrap items-center gap-x-3">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPath(each.path)}
                    className="font-mono text-[11px]"
                  >
                    {each.path}
                  </Button>
                  <span className="font-sans text-[12px] text-faint">{each.what}</span>
                </li>
              ))}
            </ul>
          </Field>
        </>
      }
    />
  )
}

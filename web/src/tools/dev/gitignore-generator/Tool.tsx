import { useMemo, useState } from 'react'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, LiveText, Notes } from '@/components/tool/LiveText'
import { SourceBox } from '@/components/tool/SourceBox'
import { Button } from '@/components/ui/button'
import { joinTemplates, templateNotes, TEMPLATES } from '@/ops/dev/make/gitignore'
import { meta } from './meta'

const GROUPS = ['Project', 'Computer and editor'] as const

export default function GitignoreGeneratorTool() {
  const [chosen, setChosen] = useState<string[]>(['Node'])
  const [own, setOwn] = useState('')
  const text = useMemo(() => joinTemplates(chosen, own), [chosen, own])
  const toggle = (id: string) =>
    setChosen(chosen.includes(id) ? chosen.filter((each) => each !== id) : [...chosen, id])

  return (
    <LiveLayout
      meta={meta}
      footnote="Put together in this tab, from templates by GitHub (CC0)"
      settings={
        <>
          {GROUPS.map((group) => (
            <fieldset key={group}>
              <legend className="mb-2 label">{group}</legend>
              <div className="flex flex-wrap gap-1.5">
                {TEMPLATES.filter((each) => each.group === group).map(({ id, label }) => {
                  const on = chosen.includes(id)
                  return (
                    <Button
                      key={id}
                      variant={on ? 'default' : 'outline'}
                      size="sm"
                      aria-pressed={on}
                      onClick={() => toggle(id)}
                    >
                      {label}
                    </Button>
                  )
                })}
              </div>
            </fieldset>
          ))}
          <SourceBox
            label="Lines of your own"
            value={own}
            onChange={setOwn}
            rows={3}
            placeholder={'.env\nsecrets/'}
          />
        </>
      }
    >
      {text ? (
        <>
          <LiveText
            text={text}
            label="the file"
            name=".gitignore"
            facts={`${(text.split('\n').length - 1).toLocaleString('en')} lines`}
          />
          <Notes notes={templateNotes(chosen)} />
          <Hint>
            Save it in the top folder of the project. If your browser names it gitignore or
            gitignore.txt, change the name to .gitignore. Files Git already follows are taken out
            with git rm --cached.
          </Hint>
        </>
      ) : (
        <Hint>Choose at least one, and the file shows here.</Hint>
      )}
    </LiveLayout>
  )
}

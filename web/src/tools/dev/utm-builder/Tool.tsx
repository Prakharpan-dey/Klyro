import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, LiveText, Notes } from '@/components/tool/LiveText'
import { SourceBox } from '@/components/tool/SourceBox'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { Input } from '@/components/ui/input'
import { campaignUrls, type Campaign } from '@/ops/dev/web/url'
import { meta } from './meta'

const FIELDS: { name: keyof Campaign; label: string; hint: string }[] = [
  { name: 'source', label: 'Source', hint: 'newsletter, google, instagram' },
  { name: 'medium', label: 'Medium', hint: 'email, cpc, social' },
  { name: 'campaign', label: 'Campaign', hint: 'summer_sale' },
  { name: 'content', label: 'Content, if any', hint: 'top_button' },
  { name: 'term', label: 'Term, if any', hint: 'running shoes' },
  { name: 'id', label: 'Campaign ID, if any', hint: 'abc.123' },
]
const EMPTY: Campaign = { source: '', medium: '', campaign: '', content: '', term: '', id: '' }

export default function UtmBuilderTool() {
  const [urls, setUrls] = useState('')
  const [campaign, setCampaign] = useState(EMPTY)
  const [plain, setPlain] = useState(true)

  const any = Object.values(campaign).some((value) => value.trim())
  const made = useMemo(
    () => (urls.trim() && any ? campaignUrls(urls, campaign, plain) : []),
    [urls, campaign, plain, any],
  )
  const good = made.flatMap(({ url }) => url ?? [])
  const notes = made
    .filter(({ problem }) => problem)
    .slice(0, 3)
    .map(({ line }) => `"${line}" is not an address and was left out.`)
  if (good.length && !campaign.source.trim()) {
    notes.push('Google Analytics needs at least a source to count these visits.')
  }

  return (
    <LiveLayout
      meta={meta}
      settings={
        <>
          <SourceBox
            label="Addresses, one on each line"
            value={urls}
            onChange={setUrls}
            rows={4}
            placeholder={'https://example.com/shop\nhttps://example.com/blog'}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {FIELDS.map(({ name, label, hint }) => (
              <Field key={name} label={label} htmlFor={`ub-${name}`}>
                <Input
                  id={`ub-${name}`}
                  value={campaign[name]}
                  onChange={(e) => setCampaign({ ...campaign, [name]: e.target.value })}
                  placeholder={hint}
                  spellCheck={false}
                  className="h-9 text-sm"
                />
              </Field>
            ))}
          </div>
          <SwitchRow
            id="ub-plain"
            label="Small letters, and _ for spaces"
            checked={plain}
            onChange={setPlain}
          />
        </>
      }
    >
      {good.length ? (
        <LiveText
          text={good.join('\n')}
          label={good.length === 1 ? 'the link' : 'the links'}
          name={good.length > 1 ? 'links.txt' : undefined}
          facts={`${good.length.toLocaleString('en')} ${good.length === 1 ? 'link' : 'links'}`}
          wrap
        />
      ) : (
        !notes.length && (
          <Hint>Add an address and say where the link will be, and it shows here.</Hint>
        )
      )}
      <Notes notes={notes} />
    </LiveLayout>
  )
}

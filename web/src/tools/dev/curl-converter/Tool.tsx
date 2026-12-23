import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { TextToolLayout } from '@/components/tool/TextToolLayout'
import { CURL_TARGETS, type CurlTarget } from '@/ops/dev/web/curl'
import { meta } from './meta'

export default function CurlConverterTool() {
  const [target, setTarget] = useState<CurlTarget>('fetch')

  return (
    <TextToolLayout
      meta={meta}
      job="curl"
      options={{ target }}
      pastedName="request.sh"
      pasteLabel="Or paste the command"
      placeholder={`curl https://api.example.com/users \\\n  -H 'Authorization: Bearer abc' \\\n  --json '{"name": "Asha"}'`}
      intakeHint="A text file with one curl command. Or paste it instead."
      empty="Paste a curl command, and the same request shows here as code."
      runLabel="SAVE THE CODE"
      footnote="Read in this tab. The request is never sent"
      before={
        <Field label="Turn it into">
          <Segmented
            label="Turn it into"
            value={target}
            onChange={setTarget}
            options={[...CURL_TARGETS]}
          />
        </Field>
      }
      after={
        <p className="font-sans text-[12px] leading-relaxed text-faint">
          In your browser’s developer tools, right-click a request in the network panel and choose
          Copy as cURL.
        </p>
      }
    />
  )
}

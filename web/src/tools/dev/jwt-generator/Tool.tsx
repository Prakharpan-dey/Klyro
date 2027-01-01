import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, LiveText, Notes, Problem } from '@/components/tool/LiveText'
import { SelectBox } from '@/components/tool/SelectBox'
import { SourceBox } from '@/components/tool/SourceBox'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { Button } from '@/components/ui/button'
import { useAsync } from '@/hooks/useAsync'
import { attempt } from '@/lib/attempt'
import { fromBase64 } from '@/ops/dev/encode/base64'
import { isShared, JWT_ALGORITHMS, setTimes, signJwt, type JwtAlgorithm } from '@/ops/dev/web/jwt'
import { meta } from './meta'

const LASTS = [
  { label: '15 minutes', seconds: 900 },
  { label: '1 hour', seconds: 3600 },
  { label: '1 day', seconds: 86400 },
  { label: '30 days', seconds: 2_592_000 },
]

const START = `{
  "sub": "1234567890",
  "name": "Asha Rao",
  "iat": ${Math.floor(Date.now() / 1000)},
  "exp": ${Math.floor(Date.now() / 1000) + 3600}
}`

export default function JwtGeneratorTool() {
  const [algorithm, setAlgorithm] = useState<JwtAlgorithm>('HS256')
  const [payload, setPayload] = useState(START)
  const [keyId, setKeyId] = useState('')
  const [key, setKey] = useState('a-test-secret-of-at-least-32-letters')
  const [base64, setBase64] = useState(false)
  const shared = isShared(algorithm)

  const header = JSON.stringify({
    alg: algorithm,
    typ: 'JWT',
    ...(keyId.trim() ? { kid: keyId.trim() } : {}),
  })
  const given = JSON.stringify([header, payload, key, base64])
  const made = useAsync(
    async () => (key.trim() ? signJwt(header, payload, algorithm, { text: key, base64 }) : ''),
    given,
  )

  /** Sets the times and leaves everything else as it was typed. */
  const [timeProblem, setTimeProblem] = useState<string>()
  const last = (seconds: number) => {
    const made = attempt(() => setTimes(payload, Math.floor(Date.now() / 1000), seconds))
    if (made.value !== undefined) setPayload(made.value)
    setTimeProblem(made.problem)
  }

  const switchTo = (next: JwtAlgorithm) => {
    // a secret is no private key, and the other way round
    if (isShared(next) !== shared) setKey('')
    setAlgorithm(next)
  }
  const least = Number(algorithm.slice(2)) / 8
  const bytes = base64
    ? attempt(() => fromBase64(key).length).value
    : new TextEncoder().encode(key).length
  const weak = shared && key.trim() && !key.trim().startsWith('{') && (bytes ?? least) < least

  return (
    <LiveLayout
      meta={meta}
      footnote="Signed in this tab. Use test keys, never a live one"
      settings={
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Signed with" htmlFor="jg-alg">
              <SelectBox
                id="jg-alg"
                value={algorithm}
                onChange={switchTo}
                options={JWT_ALGORITHMS.map((value) => ({ value, label: value }))}
              />
            </Field>
            <Field label="Key ID, if any" htmlFor="jg-kid">
              <input
                id="jg-kid"
                value={keyId}
                onChange={(e) => setKeyId(e.target.value)}
                className="tap h-9 w-full min-w-0 border border-input bg-transparent px-2.5 font-mono text-[12.5px] outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring"
              />
            </Field>
          </div>
          <SourceBox label="Claims, as JSON" value={payload} onChange={setPayload} rows={8} />
          <Field label="From now on, for">
            <div className="flex flex-wrap gap-1.5">
              {LASTS.map(({ label, seconds }) => (
                <Button key={label} variant="outline" size="sm" onClick={() => last(seconds)}>
                  {label.toUpperCase()}
                </Button>
              ))}
            </div>
            {timeProblem && (
              <p role="alert" className="font-sans text-[12px] text-destructive">
                {timeProblem}
              </p>
            )}
          </Field>
          <SourceBox
            label={shared ? 'Shared secret' : 'Private key'}
            value={key}
            onChange={setKey}
            rows={shared ? 2 : 6}
            placeholder={
              shared ? 'A secret both sides know' : '-----BEGIN PRIVATE KEY-----  or a JWK'
            }
          />
          {shared ? (
            <SwitchRow
              id="jg-b64"
              label="The secret is written as Base64"
              checked={base64}
              onChange={setBase64}
            />
          ) : (
            <p className="font-sans text-[12px] leading-relaxed text-faint">
              No key at hand? Key Pair &amp; SSH Key makes one:{' '}
              {algorithm.startsWith('ES')
                ? `ECDSA P-${{ ES256: 256, ES384: 384, ES512: 521 }[algorithm as string]}`
                : algorithm === 'EdDSA'
                  ? 'Ed25519'
                  : 'RSA 2048'}
              , as PEM.
            </p>
          )}
        </>
      }
    >
      {made?.error ? (
        <Problem>{made.error}</Problem>
      ) : made?.value ? (
        <>
          <LiveText
            text={made.value}
            label="the token"
            facts={`${made.value.length} letters`}
            wrap
          />
          <Notes
            notes={
              weak
                ? [
                    `The standard asks for at least ${least} bytes for ${algorithm}; a short secret can be guessed.`,
                  ]
                : []
            }
          />
        </>
      ) : (
        <Hint>{key.trim() ? 'Signing…' : 'Add a key, and the token shows here.'}</Hint>
      )}
    </LiveLayout>
  )
}

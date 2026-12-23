import { useMemo, useState } from 'react'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, LiveText, Notes, Problem } from '@/components/tool/LiveText'
import { SourceBox } from '@/components/tool/SourceBox'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { ValueRows } from '@/components/tool/ValueRows'
import { useAsync } from '@/hooks/useAsync'
import { useNow } from '@/hooks/useNow'
import { attempt } from '@/lib/attempt'
import { cn } from '@/lib/utils'
import { decodeJwt, isShared, verifyJwt } from '@/ops/dev/web/jwt'
import { meta } from './meta'

export default function JwtDecoderTool() {
  const [token, setToken] = useState('')
  const [key, setKey] = useState('')
  const [base64, setBase64] = useState(false)
  const now = useNow(1000, Boolean(token.trim()))

  // to the second, so a token that runs out while you look says so
  const made = useMemo(
    () => (token.trim() ? attempt(() => decodeJwt(token, now)) : undefined),
    [token, now],
  )
  const decoded = made?.value
  const shared = decoded ? isShared(decoded.algorithm) : true
  const signed = decoded && decoded.signature && !/^none$/i.test(decoded.algorithm)
  const checked = useAsync(
    async () => (signed && key.trim() ? verifyJwt(token, { text: key, base64 }) : undefined),
    JSON.stringify([token, key, base64]),
  )

  return (
    <LiveLayout
      meta={meta}
      footnote="Read in this tab. Tokens and keys are not kept"
      settings={
        <>
          <SourceBox
            label="Token"
            value={token}
            onChange={setToken}
            rows={8}
            placeholder="eyJhbGciOi…  (with or without Bearer in front)"
          />
          {signed && (
            <>
              <SourceBox
                label={shared ? 'Shared secret' : 'Public key'}
                value={key}
                onChange={setKey}
                rows={shared ? 2 : 6}
                placeholder={
                  shared
                    ? 'To check the signature'
                    : '-----BEGIN PUBLIC KEY-----  or a certificate, or a JWK'
                }
              />
              {shared && (
                <SwitchRow
                  id="jd-b64"
                  label="The secret is written as Base64"
                  checked={base64}
                  onChange={setBase64}
                />
              )}
            </>
          )}
        </>
      }
    >
      {!made ? (
        <Hint>Paste a token, and what is in it shows here.</Hint>
      ) : !decoded ? (
        <Problem>{made.problem}</Problem>
      ) : (
        <>
          <p
            role="status"
            className={cn(
              'mt-3.5 border px-3 py-2.5 font-sans text-[13px]',
              checked?.value === true
                ? 'border-local text-local'
                : checked?.value === false || checked?.error
                  ? 'border-destructive text-destructive'
                  : 'border-line text-egress',
            )}
          >
            {checked?.error
              ? checked.error
              : checked?.value === true
                ? 'The signature is right: it was made with this key.'
                : checked?.value === false
                  ? `The signature is wrong: another key, or the token was changed.${shared && !base64 && /^\s|\s$/.test(key) ? ' The secret has a space or a line break at its start or end, which counts.' : ''}`
                  : signed
                    ? 'Not checked. Anyone can write a token; add the key to check who made this one.'
                    : 'There is no signature, so nothing says who made this.'}
          </p>
          <p
            className={cn(
              'mt-2 font-sans text-[13px]',
              decoded.dates.state === 'open' ? 'text-soft' : 'text-egress',
            )}
          >
            {decoded.dates.text}.
          </p>
          <Notes notes={decoded.warnings} />
          {decoded.claims.length > 0 && (
            <ValueRows
              label="What it says"
              rows={decoded.claims.map(({ name, value, meaning }) => ({
                label: name,
                value,
                note: meaning,
              }))}
            />
          )}
          <LiveText text={decoded.payload} label="the payload" facts="Payload" />
          <LiveText
            text={decoded.header}
            label="the header"
            facts={`Header · ${decoded.algorithm || 'no algorithm'}`}
          />
        </>
      )}
    </LiveLayout>
  )
}

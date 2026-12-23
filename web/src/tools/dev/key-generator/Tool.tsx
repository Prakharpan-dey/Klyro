import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, LiveText, Notes, Problem } from '@/components/tool/LiveText'
import { SelectBox } from '@/components/tool/SelectBox'
import { ValueRows } from '@/components/tool/ValueRows'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { KEY_KINDS, makeKeys, type KeyKind, type KeyPair } from '@/ops/dev/make/keys'
import { meta } from './meta'

const ABOUT = (kind: KeyKind) =>
  kind === 'ed25519'
    ? 'Short, fast and safe. The best choice for SSH and Git today.'
    : kind.startsWith('p')
      ? 'Widely supported, and what many cloud services and JWT libraries ask for.'
      : kind === 'rsa2048'
        ? 'Works everywhere, old systems included. The least that is still advised.'
        : 'Works everywhere, but keys and signatures are long, and it takes a while to make.'

export default function KeyGeneratorTool() {
  const [kind, setKind] = useState<KeyKind>('ed25519')
  const [form, setForm] = useState<'ssh' | 'pem'>('ssh')
  const [comment, setComment] = useState('')
  const [made, setMade] = useState<KeyPair & { comment: string }>()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string>()

  const make = async () => {
    setBusy(true)
    setProblem(undefined)
    try {
      setMade({ ...(await makeKeys(kind, comment)), comment })
    } catch (err) {
      setMade(undefined)
      setProblem(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }
  const ssh = form === 'ssh'
  const old = made && (made.kind !== kind || (ssh && made.comment !== comment))

  return (
    <LiveLayout
      meta={meta}
      footnote="Made by your browser in this tab, and kept nowhere"
      settings={
        <>
          <Field label="Kind" htmlFor="kg-kind">
            <SelectBox id="kg-kind" value={kind} onChange={setKind} options={[...KEY_KINDS]} />
            <p className="font-sans text-[12px] leading-relaxed text-faint">{ABOUT(kind)}</p>
          </Field>
          <Field label="Written for">
            <Segmented
              label="Written for"
              value={form}
              onChange={setForm}
              options={[
                { value: 'ssh', label: 'SSH and Git' },
                { value: 'pem', label: 'Programs (PEM)' },
              ]}
            />
          </Field>
          {ssh && (
            <Field label="Comment, if any" htmlFor="kg-comment">
              <Input
                id="kg-comment"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="asha@laptop"
                className="h-10 text-sm"
              />
            </Field>
          )}
          <Button
            onClick={make}
            disabled={busy}
            className="h-auto py-3 text-[11.5px] font-semibold tracking-[0.12em]"
          >
            {busy ? 'MAKING…' : 'MAKE A KEY PAIR'}
          </Button>
        </>
      }
    >
      {problem ? (
        <Problem>{problem}</Problem>
      ) : !made ? (
        <Hint>
          {busy
            ? 'Looking for large prime numbers. This can take a few seconds.'
            : 'Press the button, and the two keys show here.'}
        </Hint>
      ) : (
        <>
          {old && (
            <Notes
              notes={[
                'This pair was made with the kind and comment chosen before. Make a new one to use these.',
              ]}
            />
          )}
          <div className="mt-5">
            <div className="label">Public key · give this one out</div>
            <LiveText
              text={ssh ? made.publicSsh : made.publicPem}
              label="the public key"
              name={ssh ? `${made.sshName}.pub` : 'public.pem'}
              type="application/x-pem-file"
              wrap={ssh}
            />
          </div>
          <div className="mt-5">
            <div className="label">Private key · show this one to nobody</div>
            <LiveText
              text={ssh ? made.privateSsh : made.privatePem}
              label="the private key"
              name={ssh ? made.sshName : 'private.pem'}
              type="application/x-pem-file"
            />
          </div>
          {ssh ? (
            <>
              <ValueRows
                label="Fingerprint"
                rows={[
                  {
                    label: 'Fingerprint',
                    value: made.fingerprint,
                    show: <span className="break-all">{made.fingerprint}</span>,
                  },
                ]}
              />
              <Hint>
                Save the private key in the .ssh folder of your home folder, run chmod 600 on it,
                and put the public one on the server or in your Git settings. To lock it with a
                password: ssh-keygen -p -f {made.sshName}
              </Hint>
            </>
          ) : (
            <Hint>PKCS#8 and SPKI, the two forms nearly every library reads.</Hint>
          )}
        </>
      )}
    </LiveLayout>
  )
}

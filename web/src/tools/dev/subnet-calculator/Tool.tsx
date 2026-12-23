import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint, LiveText, Notes, Problem } from '@/components/tool/LiveText'
import { NumberField } from '@/components/tool/NumberField'
import { SourceBox } from '@/components/tool/SourceBox'
import { TablePreview } from '@/components/tool/TablePreview'
import { ValueRows, type ValueRow } from '@/components/tool/ValueRows'
import { Input } from '@/components/ui/input'
import { attempt } from '@/lib/attempt'
import { numberIn } from '@/lib/numberIn'
import {
  hostsOf,
  joinNetworks,
  kindOf,
  maskOf,
  rangeToNetworks,
  readAddress,
  readNetwork,
  splitNetwork,
  wildcardOf,
  writeAddress,
  writeLong,
  writeNetwork,
  type Network,
} from '@/ops/dev/system/subnet'
import { meta } from './meta'

const PARTS = 1024
const many = (n: bigint) => n.toLocaleString('en')

function describe(network: Network): ValueRow[] {
  const { version, value, first, last, prefix } = network
  const { total, usable, from, to } = hostsOf(network)
  const four = version === 4
  const binary = value.toString(2).padStart(32, '0').match(/.{8}/g)!
  const show = (address: bigint) => writeAddress(address, version)
  return [
    { label: 'Network', value: writeNetwork(network) },
    { label: 'Kind', value: kindOf(network), plain: true },
    ...(four
      ? [
          { label: 'Mask', value: maskOf(prefix) },
          {
            label: 'Wildcard',
            value: wildcardOf(prefix),
            note: 'The mask turned round, for Cisco',
          },
        ]
      : []),
    { label: 'First host', value: show(from) },
    { label: 'Last host', value: show(to) },
    ...(four && prefix < 31 ? [{ label: 'Broadcast', value: show(last) }] : []),
    {
      label: four ? 'Hosts' : 'Addresses',
      value: many(usable),
      note: usable === total ? undefined : `of ${many(total)}, less the network and the broadcast`,
    },
    ...(value === first ? [] : [{ label: 'Your address', value: show(value) }]),
    ...(four
      ? [
          {
            label: 'As binary',
            value: binary.join('.'),
            show: (
              <>
                {binary.slice(0, 2).join('.')}.<wbr />
                {binary.slice(2).join('.')}
              </>
            ),
          },
        ]
      : [{ label: 'In full', value: writeLong(value) }]),
    { label: 'As a number', value: String(value) },
    {
      label: 'As hex',
      value: `0x${value
        .toString(16)
        .toUpperCase()
        .padStart(four ? 8 : 32, '0')}`,
    },
  ]
}

export default function SubnetCalculatorTool() {
  const [way, setWay] = useState<'one' | 'range' | 'list'>('one')
  const [text, setText] = useState('192.168.1.20/24')
  const [parts, setParts] = useState('')
  const [from, setFrom] = useState('10.0.0.5')
  const [to, setTo] = useState('10.0.1.20')
  const [list, setList] = useState('')

  const one = useMemo(() => (text.trim() ? attempt(() => readNetwork(text)) : undefined), [text])
  const network = one?.value
  const size = network?.version === 6 ? 128 : 32
  const split = useMemo(() => {
    const prefix = network && numberIn(parts, network.prefix, size)
    return network && prefix !== undefined
      ? attempt(() => splitNetwork(network, prefix, PARTS))
      : undefined
  }, [network, parts, size])
  const joined = useMemo(() => {
    if (way === 'range') {
      return from.trim() && to.trim()
        ? attempt(() => rangeToNetworks(readAddress(from), readAddress(to)))
        : undefined
    }
    if (way !== 'list' || !/[^\s,;]/.test(list)) return undefined
    return attempt(() =>
      joinNetworks(
        list
          .split(/[\n,;]+/)
          .map((line) => line.trim())
          .filter(Boolean)
          .map((line) => {
            const ends = /^(\S+)\s*-\s*(\S+)$/.exec(line)
            const { value, problem } = attempt(() =>
              ends
                ? rangeToNetworks(readAddress(ends[1]), readAddress(ends[2]))
                : [readNetwork(line)],
            )
            if (problem !== undefined) throw new Error(`In "${line}": ${problem}`)
            return value
          })
          .flat(),
      ),
    )
  }, [way, from, to, list])

  return (
    <LiveLayout
      meta={meta}
      settings={
        <>
          <Field label="Work out">
            <Segmented
              label="Work out"
              value={way}
              onChange={setWay}
              options={[
                { value: 'one', label: 'A network' },
                { value: 'range', label: 'A range' },
                { value: 'list', label: 'A list' },
              ]}
            />
          </Field>
          {way === 'one' && (
            <>
              <Field label="Address with prefix or mask" htmlFor="sc-text">
                <Input
                  id="sc-text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="10.0.0.0/8, or 10.0.0.0 255.0.0.0, or 2001:db8::/48"
                  spellCheck={false}
                  autoCapitalize="off"
                  className="h-10 font-mono text-sm"
                />
              </Field>
              {network && network.prefix < size && (
                <div className="max-w-52">
                  <NumberField
                    id="sc-parts"
                    label="Split into networks of"
                    value={parts}
                    onChange={setParts}
                    low={network.prefix}
                    high={size}
                    placeholder={`/${Math.min(size, network.prefix + 2)}`}
                  />
                </div>
              )}
            </>
          )}
          {way === 'range' && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {(
                [
                  ['sc-from', 'First address', from, setFrom],
                  ['sc-to', 'Last address', to, setTo],
                ] as const
              ).map(([id, label, value, set]) => (
                <Field key={id} label={label} htmlFor={id}>
                  <Input
                    id={id}
                    value={value}
                    onChange={(e) => set(e.target.value)}
                    spellCheck={false}
                    autoCapitalize="off"
                    className="h-10 font-mono text-sm"
                  />
                </Field>
              ))}
            </div>
          )}
          {way === 'list' && (
            <SourceBox
              label="Networks, addresses and ranges"
              value={list}
              onChange={setList}
              rows={7}
              placeholder={'10.0.0.0/25\n10.0.0.128/25\n10.0.1.7\n10.0.2.0 - 10.0.2.63'}
            />
          )}
        </>
      }
    >
      {way === 'one' ? (
        one?.problem ? (
          <Problem>{one.problem}</Problem>
        ) : !network ? (
          <Hint>Type an address, and its network shows here.</Hint>
        ) : (
          <>
            <ValueRows label="The network" rows={describe(network)} />
            {split?.value && (
              <div className="mt-5">
                <div className="label">{many(split.value.total)} networks</div>
                <TablePreview
                  label="The smaller networks"
                  names={['Network', 'First host', 'Last host']}
                  rows={split.value.parts.map((each) => {
                    const hosts = hostsOf(each)
                    return [
                      writeNetwork(each),
                      writeAddress(hosts.from, each.version),
                      writeAddress(hosts.to, each.version),
                    ]
                  })}
                  limit={PARTS}
                  total={split.value.parts.length}
                  caption={
                    <LiveText
                      text={split.value.parts.map(writeNetwork).join('\n')}
                      label="the networks"
                      name="networks.txt"
                      facts={
                        split.value.total > BigInt(PARTS)
                          ? `The first ${PARTS.toLocaleString('en')} of ${many(split.value.total)}`
                          : 'As a list'
                      }
                    />
                  }
                />
              </div>
            )}
          </>
        )
      ) : joined?.problem ? (
        <Problem>{joined.problem}</Problem>
      ) : joined?.value ? (
        <>
          <LiveText
            text={joined.value.map(writeNetwork).join('\n')}
            label="the networks"
            name="networks.txt"
            facts={`${joined.value.length.toLocaleString('en')} ${joined.value.length === 1 ? 'network' : 'networks'}, exactly these addresses`}
          />
          <Notes
            notes={
              way === 'range' && joined.value.length > 8
                ? ['The range starts or ends at an odd place, so it takes many small networks.']
                : []
            }
          />
        </>
      ) : (
        <Hint>
          {way === 'range'
            ? 'Type the first and the last address, and the networks show here.'
            : 'Paste a list, and the fewest networks that cover it show here.'}
        </Hint>
      )}
    </LiveLayout>
  )
}

import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { BITRATES, FORMAT_ORDER, FORMATS, type AudioFormat } from '@/ops/audio/encode'
import type { useOutputChoice } from './useOutputChoice'

/**
 * Output format and bitrate, the same block in every audio tool. Formats this
 * browser cannot write are not offered at all.
 */

interface OutputFieldsProps {
  output: ReturnType<typeof useOutputChoice>
  /** offer "same as input"; off for convert, where the point is to change it */
  allowSame?: boolean
  /** formats the tool cannot use, e.g. the recorder sticks to WAV and MP3 */
  only?: AudioFormat[]
}

export function OutputFields({ output, allowSame = true, only }: OutputFieldsProps) {
  const { format, setFormat, kbps, setKbps, available } = output
  const offered = FORMAT_ORDER.filter((f) => available.includes(f) && (!only || only.includes(f)))
  const spec = format === 'same' ? undefined : FORMATS[format]
  // a lossy file written back as itself still needs a bitrate, so it shows for "same"
  const lossy = format === 'same' || spec?.lossy

  return (
    <>
      <Field label="Save as">
        <Segmented
          label="Output format"
          value={format}
          onChange={setFormat}
          options={[
            ...(allowSame ? [{ value: 'same' as const, label: 'Same' }] : []),
            ...offered.map((f) => ({ value: f, label: FORMATS[f].label })),
          ]}
        />
        <p className="font-sans text-[12.5px] leading-relaxed text-faint">
          {spec
            ? spec.hint
            : 'Each file keeps its own format; FLAC and others become WAV, which loses nothing'}
        </p>
      </Field>
      {lossy && (
        <Field label="Bitrate" aside={`${kbps} kbps`}>
          <Segmented
            label="Bitrate"
            value={String(kbps)}
            onChange={(v) => setKbps(Number(v))}
            options={BITRATES.map((b) => ({ value: String(b), label: String(b) }))}
          />
          <p className="font-sans text-[12.5px] leading-relaxed text-faint">
            {kbps <= 96
              ? 'Speech and voice notes'
              : kbps <= 128
                ? 'Podcasts, lectures, background music'
                : kbps <= 192
                  ? 'Music that sounds right on most speakers'
                  : 'Near the original; larger files'}
            {format !== 'mp3' && kbps > 256 ? ' · AAC and Opus stop at 256' : ''}
          </p>
        </Field>
      )}
    </>
  )
}

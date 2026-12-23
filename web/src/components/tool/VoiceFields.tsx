import { useId, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Slider } from '@/components/ui/slider'
import type { Speech } from '@/hooks/useSpeech'
import { SelectBox } from './SelectBox'

function languageName(lang: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(lang.replace('_', '-')) ?? lang
  } catch {
    return lang
  }
}

/** The voice and its speed, and why there may be none to choose. */
export function VoiceFields({ speech }: { speech: Speech }) {
  const id = useId()
  const [moving, setMoving] = useState<number>()
  const { supported, voices, voice, lacks, rate, problem } = speech
  if (!voice) {
    return (
      <p role="status" className="font-sans text-[12.5px] leading-relaxed text-egress">
        {supported
          ? 'No voice was found on this device. The ones this browser may offer online would send your text away, so they are not used. Voices can be added in the settings of your device, under speech or language.'
          : 'This browser cannot read aloud.'}
      </p>
    )
  }
  return (
    <>
      <Field label="Voice" htmlFor={id} aside="On this device">
        <SelectBox
          id={id}
          value={voice.voiceURI}
          onChange={speech.setVoice}
          options={voices.map((each) => ({
            value: each.voiceURI,
            label: `${each.name} · ${languageName(each.lang)}`,
          }))}
        />
        {lacks && (
          <p role="status" className="font-sans text-[12px] text-egress">
            This text looks like {languageName(lacks)}, and no voice for it is on this device. It
            may be skipped or read wrongly.
          </p>
        )}
        {problem && (
          <p role="alert" className="font-sans text-[12px] text-destructive">
            {problem}
          </p>
        )}
      </Field>
      <Field label="Speed" aside={`${(moving ?? rate).toFixed(1)}x`}>
        <Slider
          min={0.5}
          max={2}
          step={0.1}
          value={[moving ?? rate]}
          onValueChange={([value]) => setMoving(value)}
          onValueCommit={([value]) => {
            setMoving(undefined)
            speech.setRate(value)
          }}
          aria-label="Speed"
        />
      </Field>
    </>
  )
}

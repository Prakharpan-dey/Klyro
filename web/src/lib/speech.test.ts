import { describe, expect, it, vi } from 'vitest'
import { createReader, deviceVoices, scriptLanguage, speechParts, type DeviceVoice } from './speech'

const voice = (name: string, lang: string, localService: boolean, standard = false) => ({
  name,
  lang,
  localService,
  voiceURI: name,
  default: standard,
})

describe('deviceVoices', () => {
  it('leaves out every voice that is not on the device', () => {
    const all = [
      voice('Online English', 'en-US', false, true),
      voice('Zira', 'en-US', true),
      { ...voice('Unsaid', 'en-US', true), localService: undefined as unknown as boolean },
    ]
    expect(deviceVoices(all, 'en-US').map((v) => v.name)).toEqual(['Zira'])
    expect(deviceVoices([all[0]], 'en-US')).toEqual([])
  })

  it('puts the wanted language first', () => {
    const all = [
      voice('Hedda', 'de-DE', true),
      voice('George', 'en-GB', true),
      voice('Heera', 'en_IN', true),
      voice('Kalpana', 'hi-IN', true),
    ]
    expect(deviceVoices(all, 'en-IN').map((v) => v.name)[0]).toBe('Heera')
    expect(deviceVoices(all, 'en-IN')[1].name).toBe('George')
    expect(deviceVoices(all, 'hi')[0].name).toBe('Kalpana')
  })
})

describe('scriptLanguage', () => {
  it.each([
    ['नमस्ते, आप कैसे हैं?', 'hi'],
    ['日本語のテキストです', 'ja'],
    ['中文文本', 'zh'],
    ['Привет', 'ru'],
    ['Hello there', undefined],
    ['12345 …', undefined],
  ])('%s', (text, lang) => expect(scriptLanguage(text)).toBe(lang))
})

describe('speechParts', () => {
  it('keeps every word, in pieces that are not too long', () => {
    const text = `One. Two three!\n\n${'word '.repeat(300)}. ${'x'.repeat(900)}`
    const parts = speechParts(text)
    expect(parts.slice(0, 2)).toEqual(['One.', 'Two three!'])
    expect(Math.max(...parts.map((p) => p.length))).toBeLessThanOrEqual(220)
    expect(parts.join('').replace(/\s/g, '')).toBe(text.replace(/\s/g, '').replace(/\.(?=x)/, '.'))
  })
  it('reads on over the line ends of a page', () => {
    const page =
      'The committee had not yet been able\nto agree on what it should say about\nthe many problems it found.\nNext one.'
    expect(speechParts(page)).toHaveLength(2)
  })
  it('skips what has nothing to say', () => {
    expect(speechParts('-----\n\n***')).toEqual([])
    expect(speechParts('-'.repeat(500))).toEqual([])
    expect(speechParts('')).toEqual([])
  })
})

describe('createReader', () => {
  const setup = () => {
    const said: Utterance[] = []
    class Utterance {
      voice: unknown = null
      lang = ''
      rate = 1
      pitch = 1
      onend: (() => void) | null = null
      onerror: (() => void) | null = null
      text: string
      constructor(text: string) {
        this.text = text
      }
    }
    const synth = {
      speak: (u: Utterance) => void said.push(u),
      // a browser ends what was being said when it is cancelled
      cancel: vi.fn(() => said.at(-1)?.onend?.()),
    }
    return { said, synth, reader: createReader(synth, (text) => new Utterance(text)) }
  }
  const on = () => ({ part: vi.fn(), end: vi.fn() })
  const local: DeviceVoice = voice('Zira', 'en-US', true)

  it('always names the voice, one part after another', () => {
    const { said, reader } = setup()
    const heard = on()
    reader.read(['a', 'b'], 0, { voice: local, rate: 1.5 }, heard)
    said[0].onend!()
    expect(said.map((u) => [u.text, u.voice, u.rate])).toEqual([
      ['a', local, 1.5],
      ['b', local, 1.5],
    ])
    said[1].onend!()
    expect(heard.part.mock.calls).toEqual([[0], [1]])
    expect(heard.end).toHaveBeenCalledExactlyOnceWith()
  })

  it('says nothing with an online voice, or none', () => {
    const { said, reader } = setup()
    const heard = on()
    reader.read(['secret'], 0, { voice: voice('Online', 'en-US', false), rate: 1 }, heard)
    reader.read(['secret'], 0, { voice: undefined as unknown as DeviceVoice, rate: 1 }, heard)
    expect(said).toEqual([])
    expect(heard.end).toHaveBeenCalledTimes(2)
  })

  it('stays quiet once stopped, though stopping ends the part', () => {
    const { said, reader } = setup()
    const heard = on()
    reader.read(['a', 'b', 'c'], 0, { voice: local, rate: 1 }, heard)
    reader.stop()
    expect(said).toHaveLength(1)
    reader.read(['x', 'y'], 1, { voice: local, rate: 1 }, heard)
    expect(said.map((u) => u.text)).toEqual(['a', 'y'])
  })
})

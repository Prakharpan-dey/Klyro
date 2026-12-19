import { describe, expect, it } from 'vitest'
import { meterFraction, micErrorMessage, pickRecordingType, rmsDb } from './recorder'

describe('level meter', () => {
  it('reads RMS in dBFS', () => {
    expect(rmsDb(new Float32Array(100).fill(1))).toBeCloseTo(0)
    expect(rmsDb(new Float32Array(100).fill(0.1))).toBeCloseTo(-20)
    expect(rmsDb(new Float32Array(10))).toBe(-Infinity)
    expect(rmsDb(new Float32Array(0))).toBe(-Infinity)
  })

  it('maps -60..0 dB onto the meter', () => {
    expect(meterFraction(-Infinity)).toBe(0)
    expect(meterFraction(-80)).toBe(0)
    expect(meterFraction(-30)).toBeCloseTo(0.5)
    expect(meterFraction(0)).toBe(1)
    expect(meterFraction(6)).toBe(1)
  })
})

describe('pickRecordingType', () => {
  it('prefers Opus in WebM, then whatever the browser has', () => {
    expect(pickRecordingType(() => true)).toBe('audio/webm;codecs=opus')
    expect(pickRecordingType((t) => t === 'audio/mp4')).toBe('audio/mp4')
    expect(pickRecordingType(() => false)).toBe('')
  })
})

describe('micErrorMessage', () => {
  const named = (name: string) => Object.assign(new Error('x'), { name })

  it('explains a refusal, a missing device and a busy one differently', () => {
    const denied = micErrorMessage(named('NotAllowedError'))
    const missing = micErrorMessage(named('NotFoundError'))
    const busy = micErrorMessage(named('NotReadableError'))
    expect(denied).toMatch(/blocked/)
    expect(missing).toMatch(/No microphone/)
    expect(busy).toMatch(/busy/)
    expect(new Set([denied, missing, busy]).size).toBe(3)
  })

  it('has something to say about anything else', () => {
    expect(micErrorMessage('strange')).toMatch(/could not be opened/)
    expect(micErrorMessage(named('Unsupported'))).toMatch(/https/)
  })
})

import { expect, it } from 'vitest'
import { pickVideoType, recordingName, recordProblem } from './record'

it('prefers MP4 where it can be written with sound', () => {
  expect(pickVideoType(() => true)).toMatch(/^video\/mp4;codecs=avc1/)
  expect(pickVideoType((type) => type.includes('webm'))).toBe('video/webm;codecs=vp9,opus')
  expect(pickVideoType(() => false)).toBe('')
})

it('says what went wrong in words', () => {
  const named = (name: string) => Object.assign(new Error('x'), { name })
  expect(recordProblem(named('NotAllowedError'), 'camera')).toMatch(/blocked/)
  expect(recordProblem(named('NotAllowedError'), 'screen')).toMatch(/Nothing was shared/)
  expect(recordProblem(named('Unsupported'), 'screen')).toMatch(/Phones/)
  expect(recordProblem('odd', 'screen')).toMatch(/could not be started/)
})

it('names files so that they sort', () => {
  expect(recordingName('screen', new Date(2026, 0, 2, 3, 4))).toBe('screen-2026-01-02-03.04')
})

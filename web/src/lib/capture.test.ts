import { expect, it, vi } from 'vitest'
import { captureFor } from './capture'

/** A device whose permission question is answered by hand. */
function device() {
  const answers: ((stream: MediaStream) => void)[] = []
  const make = () => {
    const track = { stop: vi.fn() }
    return { track, stream: { getTracks: () => [track] } as unknown as MediaStream }
  }
  return { answers, make, ask: () => new Promise<MediaStream>((yes) => answers.push(yes)) }
}

it('hands over what was asked for', async () => {
  const { answers, make, ask } = device()
  const { track, stream } = make()
  const opened = captureFor(ask).open({ video: true })
  answers[0](stream)
  expect(await opened).toBe(stream)
  expect(track.stop).not.toHaveBeenCalled()
})

it('switches off what comes after the page was left', async () => {
  const { answers, make, ask } = device()
  const { track, stream } = make()
  const capture = captureFor(ask)
  const opened = capture.open({ video: true })
  capture.leave()
  answers[0](stream)
  expect(await opened).toBeUndefined()
  expect(track.stop).toHaveBeenCalledTimes(1)
})

it('passes a refusal on only to who is still waiting', async () => {
  const no = () => Promise.reject(new Error('refused'))
  await expect(captureFor(no).open({})).rejects.toThrow('refused')
  const capture = captureFor(no)
  const opened = capture.open({})
  capture.leave()
  expect(await opened).toBeUndefined()
})

it('keeps only the newest of two requests', async () => {
  const { answers, make, ask } = device()
  const [first, second] = [make(), make()]
  const capture = captureFor(ask)
  const opened = [capture.open({}), capture.open({})]
  answers[0](first.stream)
  answers[1](second.stream)
  expect(await Promise.all(opened)).toEqual([undefined, second.stream])
  expect(first.track.stop).toHaveBeenCalled()
  expect(second.track.stop).not.toHaveBeenCalled()
})

import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { framePage, LINES_BEFORE, ownLine, readMessage, wrapCode } from './play'

/** The code as its worker would run it, and what it says. */
async function run(code: string) {
  const said: { kind: string; text: string; line?: number }[] = []
  const hear: Record<string, (event: unknown) => void> = {}
  const self = {
    postMessage: (message: (typeof said)[number]) => void said.push(message),
    addEventListener: (name: string, listener: (event: unknown) => void) =>
      void (hear[name] = listener),
    dispatchEvent: (event: { type: string }) => hear[event.type]?.(event),
    console: undefined as unknown,
  }
  class Event {
    type: string
    constructor(type: string) {
      this.type = type
    }
  }
  await runInNewContext(
    wrapCode(code).replace('self.postMessage.bind(self)', 'self.postMessage'),
    Object.defineProperty({ self, Event, performance }, 'console', { get: () => self.console }),
    { filename: 'blob:x' },
  )
  return said
}
const texts = async (code: string) => (await run(code)).map(({ text }) => text)

describe('the playground', () => {
  it('shows values as people write them', async () => {
    expect(await texts("console.log(1, 'a', { x: [1, 'b'] }, null, -0, 5n, [undefined])")).toEqual([
      '1 a { x: [1, "b"] } null -0 5n [undefined]',
      '',
    ])
    expect((await texts('const a = { n: 1 }; a.me = a; console.log(a)'))[0]).toBe(
      '{ n: 1, me: [itself] }',
    )
    expect((await texts('console.log(new Map([[1, new Set([2])]]), class A {}, /x/g)'))[0]).toBe(
      'Map(1) { 1 => Set(1) { 2 } } [class A] /x/g',
    )
    expect((await texts("console.log('%s is %d%%', 'x', 4.7, 'more')"))[0]).toBe('x is 4% more')
    expect((await texts("console.table([{ a: 1, b: 2 }], ['b'])"))[0]).toBe('   b\n0  2')
    expect((await texts('self.postMessage({ kind: 1 })'))[0]).toBe('postMessage: { kind: 1 }')
    expect((await texts('console.table([{ a: 1 }, { a: 22, b: 3 }])'))[0]).toBe(
      '   a   b\n0  1\n1  22  3',
    )
  })
  it('shows wrapped values, reasons and what throws', async () => {
    const [first] = await texts(
      "console.log(new Number(5), { get a() { throw new TypeError('x') }, b: 1 }, new Error('top', { cause: new Error('low') }))",
    )
    expect(first).toBe(
      '[Number: 5] { a: [throws TypeError], b: 1 } Error: top (because of Error: low)',
    )
  })
  it('begins to count anew after it is cleared', async () => {
    const said = await run(
      "for (let i = 0; i < 2500; i++) { console.clear(); console.log('step', i) }",
    )
    expect(said.at(-2)).toEqual({ kind: 'log', text: 'step 2499' })
    expect(said.some(({ kind }) => kind === 'flood')).toBe(false)
  })
  it('says where it went wrong, in the lines that were typed', async () => {
    const said = await run('const a = {}\n\na.b.c()')
    expect(said[0]).toMatchObject({ kind: 'error' })
    expect(ownLine(said[0].line, 'const a = {}\n\na.b.c()')).toBe(3)
    expect(said[1].kind).toBe('failed')
    expect(ownLine(LINES_BEFORE, 'a')).toBeUndefined()
    expect(ownLine(LINES_BEFORE + 2, 'a')).toBeUndefined()
  })
  it('waits, and stops counting at some point', async () => {
    expect(await texts('console.log(await Promise.resolve(3))')).toEqual(['3', ''])
    const many = await run('for (let i = 0; i < 5000; i++) console.log(i)')
    expect(many).toHaveLength(2002)
    expect(many[2000].kind).toBe('flood')
  })
  it('trusts no message', () => {
    expect(readMessage('x')).toBeUndefined()
    expect(readMessage({ kind: 'log', text: {}, run: 1 })).toBeUndefined()
    expect(readMessage({ kind: 'evil', text: 'x', run: 1 })).toBeUndefined()
    expect(readMessage({ kind: 'log', text: 'x', run: 1, line: 'a', more: 2 })).toEqual({
      kind: 'log',
      text: 'x',
      run: 1,
    })
  })
  it('puts nothing into the frame but its own script', () => {
    expect(framePage('https://a.b/c.js')).toBe(
      '<!doctype html><script src="https://a.b/c.js"></script>',
    )
  })
})

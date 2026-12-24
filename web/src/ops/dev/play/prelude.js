{
  // comes before the code of the visitor, in the same worker
  const send = self.postMessage.bind(self)
  // there is nobody to talk to, and a message is best shown like everything else
  Object.defineProperty(self, 'postMessage', {
    value: (message) => self.console.log('postMessage:', message),
  })
  const MOST = 2000
  let count = 0
  const show = (value, deep = 0, seen = []) => {
    if (typeof value === 'string') return deep ? JSON.stringify(value) : value
    if (typeof value === 'bigint') return `${value}n`
    if (typeof value === 'symbol') return value.toString()
    if (Object.is(value, -0)) return '-0'
    if (typeof value === 'function') {
      const kind = /^class\b/.test(Function.prototype.toString.call(value)) ? 'class' : 'function'
      return `[${kind} ${value.name || 'without a name'}]`
    }
    if (typeof value !== 'object' || value === null) return String(value)
    if (seen.includes(value)) return '[itself]'
    const next = [...seen, value]
    const each = (item) => show(item, deep + 1, next)
    if (value instanceof Error) {
      const text = value.stack?.split('\n    at ')[0] || String(value)
      return value.cause === undefined
        ? text
        : `${text} (because of ${show(value.cause, deep + 1, next)})`
    }
    if (value instanceof Date) return isNaN(value) ? 'Invalid Date' : value.toISOString()
    if (value instanceof RegExp) return String(value)
    if (value instanceof Number || value instanceof String || value instanceof Boolean) {
      return `[${value.constructor.name}: ${show(value.valueOf(), 1)}]`
    }
    if (typeof URL === 'function' && value instanceof URL) return `URL ${value.href}`
    if (typeof URLSearchParams === 'function' && value instanceof URLSearchParams) {
      return `URLSearchParams ${value}`
    }
    if (value instanceof Promise) return '[Promise]'
    if (deep > 4) return Array.isArray(value) ? '[…]' : '{…}'
    const cut = (items, more) => (more > 0 ? [...items, `… ${more} more`] : items)
    let parts
    let [open, close] = ['{', '}']
    if (Array.isArray(value) || ArrayBuffer.isView(value)) {
      ;[open, close] = ['[', ']']
      if (!Array.isArray(value)) open = `${value.constructor.name} [`
      const items = value.length === undefined ? [] : Array.from(value.slice(0, 100))
      parts = cut(items.map(each), (value.length ?? 0) - 100)
    } else if (value instanceof Map) {
      open = `Map(${value.size}) {`
      const items = [...value].slice(0, 100).map(([key, item]) => `${each(key)} => ${each(item)}`)
      parts = cut(items, value.size - 100)
    } else if (value instanceof Set) {
      open = `Set(${value.size}) {`
      parts = cut([...value].slice(0, 100).map(each), value.size - 100)
    } else {
      const name = Object.getPrototypeOf(value)?.constructor?.name
      if (name && name !== 'Object') open = `${name} {`
      const keys = Object.keys(value)
      parts = cut(
        keys.slice(0, 100).map((key) => {
          const label = /^[\w$]+$/.test(key) ? key : JSON.stringify(key)
          let item
          try {
            item = each(value[key])
          } catch (error) {
            item = `[throws ${error?.name ?? 'something'}]`
          }
          return `${label}: ${item}`
        }),
        keys.length - 100,
      )
    }
    if (!parts.length) return open + close
    const flat = parts.join(', ')
    if (flat.length < 72 && !flat.includes('\n')) {
      return open === '[' ? `[${flat}]` : `${open} ${flat} ${close}`
    }
    const pad = '  '.repeat(deep + 1)
    return `${open}\n${parts.map((part) => pad + part).join(',\n')}\n${'  '.repeat(deep)}${close}`
  }
  const safe = (value, deep) => {
    try {
      return show(value, deep)
    } catch {
      return '[cannot be shown]'
    }
  }
  const words = (values) => {
    // console.log('%s is %d', 'x', 1) puts the values into the text
    if (typeof values[0] === 'string' && /%[sdifoOjc%]/.test(values[0]) && values.length > 1) {
      const rest = values.slice(1)
      const text = values[0].replace(/%([sdifoOjc%])/g, (whole, kind) => {
        if (kind === '%') return '%'
        if (!rest.length) return whole
        const value = rest.shift()
        if (kind === 'c') return ''
        if (kind === 'd' || kind === 'i') return String(Math.trunc(Number(value)))
        if (kind === 'f') return String(Number(value))
        return safe(value, kind === 's' ? 0 : 1)
      })
      return [text, ...rest.map((value) => safe(value, 0))].join(' ')
    }
    return values.map((value) => safe(value, 0)).join(' ')
  }
  let inset = 0
  const tell = (kind, text) => {
    count++
    if (count > MOST) {
      if (count === MOST + 1) send({ kind: 'flood', text: '' })
      return
    }
    const own = String(text)
    const whole = own.length > 20000 ? `${own.slice(0, 20000)}…` : own
    send({ kind, text: inset ? whole.replace(/^/gm, '  '.repeat(inset)) : whole })
  }
  const counts = {}
  const timers = {}
  const took = (name) => {
    const from = timers[name]
    return from === undefined
      ? `There is no timer ${name}`
      : `${name}: ${(performance.now() - from).toFixed(2)} ms`
  }
  const table = (rows, wanted) => {
    if (typeof rows !== 'object' || rows === null) return words([rows])
    const list = rows instanceof Map ? [...rows] : Object.entries(rows)
    const columns = []
    for (const [, row] of list) {
      if (typeof row !== 'object' || row === null) continue
      for (const key of Object.keys(row)) if (!columns.includes(key)) columns.push(key)
    }
    if (Array.isArray(wanted)) columns.splice(0, columns.length, ...wanted.map(String))
    const plain = list.some(([, row]) => typeof row !== 'object' || row === null)
    const head = ['', ...columns.slice(0, 20), ...(plain ? ['value'] : [])]
    const lines = list.slice(0, 500).map(([key, row]) => {
      const inner = typeof row === 'object' && row !== null
      return [
        String(key),
        ...columns.slice(0, 20).map((name) => (inner && name in row ? safe(row[name], 1) : '')),
        ...(plain ? [inner ? '' : safe(row, 1)] : []),
      ]
    })
    const all = [head, ...lines].map((line) => line.map((cell) => cell.replace(/\n\s*/g, ' ')))
    const wide = head.map((_, i) => Math.max(...all.map((line) => line[i].length)))
    return all
      .map((line) =>
        line
          .map((cell, i) => cell.padEnd(wide[i]))
          .join('  ')
          .trimEnd(),
      )
      .join('\n')
  }
  self.console = {
    log: (...values) => tell('log', words(values)),
    info: (...values) => tell('log', words(values)),
    debug: (...values) => tell('log', words(values)),
    warn: (...values) => tell('warn', words(values)),
    error: (...values) => tell('error', words(values)),
    trace: (...values) => tell('log', `Trace: ${words(values)}`),
    dirxml: (...values) => tell('log', words(values)),
    dir: (value) => tell('log', safe(value, 0)),
    table: (rows, wanted) => tell('table', table(rows, wanted)),
    assert: (ok, ...values) =>
      ok || tell('error', `Not true${values.length ? `: ${words(values)}` : ''}`),
    group: (...values) => {
      if (values.length) tell('log', words(values))
      inset++
    },
    groupCollapsed: (...values) => self.console.group(...values),
    groupEnd: () => (inset = Math.max(0, inset - 1)),
    count: (name = 'default') =>
      tell('log', `${name}: ${(counts[name] = (counts[name] ?? 0) + 1)}`),
    countReset: (name = 'default') => delete counts[name],
    time: (name = 'default') => (timers[name] = performance.now()),
    timeLog: (name = 'default') => tell('log', took(name)),
    timeEnd: (name = 'default') => {
      tell('log', took(name))
      delete timers[name]
    },
    clear: () => {
      count = 0
      send({ kind: 'clear', text: '' })
    },
  }
  /** where it went wrong, from the first place in this file that the error names */
  const lineOf = (error) =>
    Number(/blob:[^\n]*?:(\d+):\d+/.exec(error?.stack ?? '')?.[1]) || undefined
  const failed = (error) => send({ kind: 'error', text: safe(error, 0), line: lineOf(error) })
  self.addEventListener('unhandledrejection', (event) => {
    event.preventDefault()
    failed(event.reason)
  })
  self.addEventListener('klyro-fail', ({ error }) => {
    failed(error)
    send({ kind: 'failed', text: '' })
  })
  // the last thing the code does, out of its reach
  self.addEventListener('klyro-end', () => send({ kind: 'end', text: '' }))
}

export interface AsciiRow {
  code: number
  /** what it is shown as: a letter, or a short name such as LF */
  char: string
  name: string
  hex: string
  octal: string
  binary: string
  html: string
  /** how to write it in code, when it cannot be typed */
  escape?: string
  /** the keys that send it in a terminal */
  keys?: string
}

const CONTROLS: [short: string, name: string][] = [
  ['NUL', 'Null: ends text in C'],
  ['SOH', 'Start of heading'],
  ['STX', 'Start of text'],
  ['ETX', 'End of text: stops a program'],
  ['EOT', 'End of input'],
  ['ENQ', 'Enquiry'],
  ['ACK', 'Acknowledge'],
  ['BEL', 'Bell'],
  ['BS', 'Backspace'],
  ['HT', 'Tab'],
  ['LF', 'Line feed: a new line'],
  ['VT', 'Vertical tab'],
  ['FF', 'Form feed: a new page'],
  ['CR', 'Carriage return: with LF, a new line on Windows'],
  ['SO', 'Shift out'],
  ['SI', 'Shift in'],
  ['DLE', 'Data link escape'],
  ['DC1', 'Go on (XON)'],
  ['DC2', 'Device control 2'],
  ['DC3', 'Pause (XOFF)'],
  ['DC4', 'Device control 4'],
  ['NAK', 'Negative acknowledge'],
  ['SYN', 'Synchronous idle'],
  ['ETB', 'End of block'],
  ['CAN', 'Cancel'],
  ['EM', 'End of medium'],
  ['SUB', 'Substitute: end of file on Windows'],
  ['ESC', 'Escape: starts colours in a terminal'],
  ['FS', 'File separator'],
  ['GS', 'Group separator'],
  ['RS', 'Record separator'],
  ['US', 'Unit separator'],
]
const ESCAPES: Record<number, string> = {
  0: '\\0',
  7: '\\a',
  8: '\\b',
  9: '\\t',
  10: '\\n',
  11: '\\v',
  12: '\\f',
  13: '\\r',
  27: '\\e',
  34: '\\"',
  39: "\\'",
  92: '\\\\',
}
const SIGNS =
  'Space,Exclamation mark,Quotation mark,Number sign,Dollar sign,Percent sign,Ampersand,Apostrophe,Left bracket,Right bracket,Asterisk,Plus sign,Comma,Hyphen or minus,Full stop,Slash,Colon,Semicolon,Less than,Equals sign,Greater than,Question mark,At sign,Left square bracket,Backslash,Right square bracket,Caret,Underscore,Backtick,Left brace,Vertical bar,Right brace,Tilde'.split(
    ',',
  )

let sign = 0
export const ASCII: AsciiRow[] = Array.from({ length: 128 }, (_, code) => {
  const control = code < 32 ? CONTROLS[code] : code === 127 ? ['DEL', 'Delete'] : undefined
  const char = String.fromCharCode(code)
  const name = control
    ? control[1]
    : /\d/.test(char)
      ? `Digit ${char}`
      : /[A-Z]/.test(char)
        ? `Capital ${char}`
        : /[a-z]/.test(char)
          ? `Small ${char}`
          : SIGNS[sign++]
  return {
    code,
    char: control ? control[0] : code === 32 ? 'space' : char,
    name,
    hex: code.toString(16).toUpperCase().padStart(2, '0'),
    octal: code.toString(8).padStart(3, '0'),
    binary: code.toString(2).padStart(8, '0'),
    html: `&#${code};`,
    escape: ESCAPES[code],
    keys: control ? `Ctrl+${code === 127 ? '?' : String.fromCharCode(code + 64)}` : undefined,
  }
})

/** One character finds itself; more is looked for in every column. */
export function findAscii(query: string): AsciiRow[] {
  if (query === ' ' || (query && query.length === 1 && !/\d/.test(query))) {
    return ASCII.filter(({ code }) => code === query.charCodeAt(0))
  }
  const text = query
    .trim()
    .toLowerCase()
    .replace(/^(ctrl|control)\s*[- ]\s*(?=.$)/, 'ctrl+')
    // seven digits are the whole of ASCII, and the table writes eight
    .replace(/^[01]{7}$/, '0$&')
  if (!text) return ASCII
  if (/^(newline|new line|line break|eol)$/.test(text)) return [ASCII[10]]
  const forms: [RegExp, number][] = [
    [/^(?:0x|\\x|u\+|\\u|&#x)0*([\da-f]{1,4});?$/, 16],
    [/^0b([01]{1,8})$/, 2],
    [/^0o([0-7]{1,3})$/, 8],
    [/^&#0*(\d{1,3});?$/, 10],
  ]
  for (const [form, base] of forms) {
    const digits = form.exec(text)?.[1]
    if (digits) return ASCII.filter(({ code }) => code === parseInt(digits, base))
  }
  // ^C is how a terminal shows Ctrl+C
  const control = /^\^([a-z@[\\\]^_?])$/.exec(text)?.[1]
  if (control) return ASCII.filter(({ keys }) => keys?.toLowerCase() === `ctrl+${control}`)
  if (/^\d{1,3}$/.test(text)) {
    return ASCII.filter(
      ({ code, char, hex: h, octal }) =>
        String(code) === text || char === text || h.toLowerCase() === text || octal === text,
    )
  }
  return ASCII.filter(
    ({ char, name, hex: h, binary, escape, keys }) =>
      char.toLowerCase() === text ||
      name.toLowerCase().includes(text) ||
      h.toLowerCase() === text ||
      binary === text ||
      escape === text ||
      keys?.toLowerCase() === text,
  )
}

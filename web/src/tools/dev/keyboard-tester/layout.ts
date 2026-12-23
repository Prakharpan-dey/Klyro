/** A full keyboard by `event.code`, which says where a key is and not what is printed on it. */

export interface KeySpot {
  code: string
  label: string
  /** in quarters of an ordinary key */
  width?: number
}

const k = (code: string, label = code, width = 4): KeySpot => ({ code, label, width })
const letters = (text: string) => [...text].map((c) => k(`Key${c}`, c))
const gap = (width: number): KeySpot => ({ code: '', label: '', width })

export const MAIN: KeySpot[][] = [
  [
    k('Escape', 'Esc'),
    gap(4),
    ...[1, 2, 3, 4].map((n) => k(`F${n}`)),
    gap(2),
    ...[5, 6, 7, 8].map((n) => k(`F${n}`)),
    gap(2),
    ...[9, 10, 11, 12].map((n) => k(`F${n}`)),
  ],
  [
    k('Backquote', '`'),
    ...[...'1234567890'].map((n) => k(`Digit${n}`, n)),
    k('Minus', '-'),
    k('Equal', '='),
    k('Backspace', 'Back', 8),
  ],
  [
    k('Tab', 'Tab', 6),
    ...letters('QWERTYUIOP'),
    k('BracketLeft', '['),
    k('BracketRight', ']'),
    k('Backslash', '\\', 6),
  ],
  [
    k('CapsLock', 'Caps', 7),
    ...letters('ASDFGHJKL'),
    k('Semicolon', ';'),
    k('Quote', "'"),
    k('Enter', 'Enter', 9),
  ],
  [
    k('ShiftLeft', 'Shift', 5),
    k('IntlBackslash', '\\'),
    ...letters('ZXCVBNM'),
    k('Comma', ','),
    k('Period', '.'),
    k('Slash', '/'),
    k('ShiftRight', 'Shift', 11),
  ],
  [
    k('ControlLeft', 'Ctrl', 5),
    k('MetaLeft', 'Win', 5),
    k('AltLeft', 'Alt', 5),
    k('Space', 'Space', 25),
    k('AltRight', 'Alt', 5),
    k('MetaRight', 'Win', 5),
    k('ContextMenu', 'Menu', 5),
    k('ControlRight', 'Ctrl', 5),
  ],
]

export const SIDE: KeySpot[][] = [
  [k('PrintScreen', 'PrSc'), k('ScrollLock', 'ScLk'), k('Pause', 'Brk')],
  [k('Insert', 'Ins'), k('Home'), k('PageUp', 'PgUp')],
  [k('Delete', 'Del'), k('End'), k('PageDown', 'PgDn')],
  [gap(12)],
  [gap(4), k('ArrowUp', '↑'), gap(4)],
  [k('ArrowLeft', '←'), k('ArrowDown', '↓'), k('ArrowRight', '→')],
]

const pad = (n: number | string, label = String(n), width = 4) => k(`Numpad${n}`, label, width)
export const PAD: KeySpot[][] = [
  [gap(16)],
  [k('NumLock', 'Num'), pad('Divide', '/'), pad('Multiply', '*'), pad('Subtract', '-')],
  [pad(7), pad(8), pad(9), pad('Add', '+')],
  [pad(4), pad(5), pad(6), gap(4)],
  [pad(1), pad(2), pad(3), pad('Enter', 'Ent')],
  [pad(0, '0', 8), pad('Decimal', '.'), gap(4)],
]

export const KNOWN = new Set(
  [...MAIN, ...SIDE, ...PAD].flat().flatMap(({ code }) => (code ? [code] : [])),
)

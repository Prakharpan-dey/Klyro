/**
 * The line a mistake is on, with a mark under the place. The place is read
 * back from the message, which always ends in "(line 3, column 7)".
 */
export function JsonMistake({ text, message }: { text: string; message: string }) {
  const place = /\(line (\d+), column (\d+)\)$/.exec(message)
  if (!place) return null
  const column = Number(place[2])
  const line = text.split(/\r\n|\n|\r/)[Number(place[1]) - 1]
  if (!line?.trim()) return null

  // a minified file is one endless line, so only what is near the place is shown
  const from = Math.max(0, column - 41)
  const shown = line.slice(from, column + 40).replaceAll('\t', ' ')
  const lead = from ? '…' : ''
  return (
    <pre
      aria-label="The line with the mistake"
      className="mt-2 overflow-x-auto border border-line-soft p-3 font-mono text-[11.5px] leading-relaxed text-soft"
    >
      {lead}
      {shown}
      {column + 40 < line.length && '…'}
      {'\n'}
      <span aria-hidden className="text-destructive">
        {' '.repeat(lead.length + column - 1 - from)}^
      </span>
    </pre>
  )
}

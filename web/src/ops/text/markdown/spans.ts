import type { Span } from '../../office/markdown'

export type Mark = 'link' | 'italic' | 'bold' | 'strike'

/** Outer first, where two marks cover the same words. */
const ORDER: Mark[] = ['link', 'italic', 'bold', 'strike']

const has = (span: Span, mark: Mark) => (mark === 'link' ? span.href !== undefined : span[mark])
const goesOn = (a: Span, b: Span, mark: Mark) =>
  Boolean(has(a, mark) && has(b, mark)) &&
  (mark !== 'link' || (a.href === b.href && a.link === b.link && a.title === b.title))

/**
 * Spans each carry their own styles; HTML and Markdown want them nested. The
 * mark that goes on for longest is opened first, so that few have to be closed
 * and opened again in the middle.
 */
export function nestSpans(
  spans: Span[],
  write: {
    open: (mark: Mark, span: Span) => void
    close: (mark: Mark, span: Span) => void
    text: (span: Span) => void
  },
) {
  const open: { mark: Mark; span: Span }[] = []
  /** how far each mark goes on from each span; worked out once, from the end */
  const reach = Object.fromEntries(
    ORDER.map((mark) => {
      const ends = new Array<number>(spans.length)
      for (let i = spans.length - 1; i >= 0; i--) {
        ends[i] = i + 1 < spans.length && goesOn(spans[i], spans[i + 1], mark) ? ends[i + 1] : i
      }
      return [mark, ends]
    }),
  ) as Record<Mark, number[]>

  spans.forEach((span, i) => {
    const before = spans[i - 1]
    // a mark that ends here takes the ones inside it along
    const ended = open.findIndex(({ mark }) => !goesOn(before, span, mark))
    if (ended >= 0) {
      for (const each of open.splice(ended).reverse()) write.close(each.mark, each.span)
    }
    const wanted = ORDER.filter(
      (mark) => has(span, mark) && !open.some((each) => each.mark === mark),
    ).sort((a, b) => reach[b][i] - reach[a][i] || ORDER.indexOf(a) - ORDER.indexOf(b))
    for (const mark of wanted) {
      open.push({ mark, span })
      write.open(mark, span)
    }
    write.text(span)
  })
  for (const each of open.reverse()) write.close(each.mark, each.span)
}

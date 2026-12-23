export interface RepeatOptions {
  times: number
  between: string
  /** 1. 2. 3. in front of each */
  numbered: boolean
}

/** More than this makes the page itself slow. */
export const MOST_LETTERS = 5_000_000

export function repeatText(text: string, { times, between, numbered }: RepeatOptions): string {
  const size = (text.length + between.length + (numbered ? 8 : 0)) * times
  if (size > MOST_LETTERS) {
    const most = Math.floor(MOST_LETTERS / (size / times))
    throw new Error(
      `That would be ${Math.round(size / 1e6).toLocaleString('en')} million letters. Up to ${most.toLocaleString('en')} times fits here`,
    )
  }
  const one = (i: number) => (numbered ? `${i + 1}. ${text}` : text)
  return Array.from({ length: times }, (_, i) => one(i)).join(between)
}

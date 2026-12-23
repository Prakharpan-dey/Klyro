export type Attempt<T> = { value: T; problem?: undefined } | { value?: undefined; problem: string }

/** Runs something that may throw, and keeps what it says when it does. */
export function attempt<T>(work: () => T): Attempt<T> {
  try {
    return { value: work() }
  } catch (err) {
    return { problem: err instanceof Error ? err.message : String(err) }
  }
}

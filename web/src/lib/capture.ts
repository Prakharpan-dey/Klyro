/**
 * A camera or microphone, asked for by a page that may be gone by the time the
 * visitor says yes. Whatever comes in after that, or after a newer request, is
 * switched off at once: the light must never stay on with nobody there.
 */
export function captureFor(ask: (wanted: MediaStreamConstraints) => Promise<MediaStream>) {
  let latest = 0
  return {
    /** Nothing when nobody is waiting for it any more. */
    async open(wanted: MediaStreamConstraints): Promise<MediaStream | undefined> {
      const own = ++latest
      let stream: MediaStream
      try {
        stream = await ask(wanted)
      } catch (err) {
        // a refusal nobody is waiting for is no news
        if (own === latest) throw err
        return undefined
      }
      if (own === latest) return stream
      for (const track of stream.getTracks()) track.stop()
      return undefined
    },
    /** The page is going, or has changed its mind. */
    leave() {
      latest++
    },
  }
}

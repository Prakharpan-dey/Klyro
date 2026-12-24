import { useState } from 'react'
import { DownloadSimpleIcon } from '@phosphor-icons/react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { saveFile } from '@/lib/download'

/** Makes a picture only when it is asked for, as a large one takes a moment. */
export function SavePicture({
  make,
  name,
  children,
}: {
  make: () => Promise<Blob>
  name: string
  children: string
}) {
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try {
      // one frame, so that the button is seen to be at work
      await new Promise((done) => setTimeout(done, 20))
      saveFile(await make(), name)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'The picture could not be made')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Button variant="outline" size="sm" onClick={save} disabled={busy} className="tracking-[0.1em]">
      <DownloadSimpleIcon data-icon="inline-start" />
      {busy ? 'DRAWING…' : children}
    </Button>
  )
}

import { toast } from 'sonner'

/** Puts text on the clipboard; says so in a toast when the browser refuses. */
export async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    toast.error('The browser would not allow copying here')
    return false
  }
}

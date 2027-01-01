import { XIcon } from '@phosphor-icons/react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { ToolMenu } from './ToolMenu'

/** The tool menu where there is no room for a rail: over the whole of a small screen. */
export function MenuPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          // a keyboard over half the screen is not a good start; the box is one tap away
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            ;(event.currentTarget as HTMLElement).focus()
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            // the palette may have taken over, and then the focus is its own
            if (document.querySelector('[data-state=open] [cmdk-input]')) return
            // nor is it wanted back once a tool was chosen and its headline has it
            if (document.activeElement?.matches('main h1')) return
            document.querySelector<HTMLElement>('[data-open-tools]')?.focus()
          }}
          // Esc empties the search first; the menu itself does that
          onEscapeKeyDown={(event) => {
            const box = document.activeElement?.closest('[data-menu]')?.querySelector('input')
            if (box?.value) event.preventDefault()
          }}
          tabIndex={-1}
          className="fixed inset-y-0 left-0 z-50 flex w-full flex-col border-r border-line bg-panel outline-none sm:max-w-sm"
        >
          <div className="flex h-12 shrink-0 items-center justify-between border-b border-line pl-3">
            <DialogPrimitive.Title className="font-sans text-[15px] font-medium text-foreground">
              Tools
            </DialogPrimitive.Title>
            <DialogPrimitive.Close
              aria-label="Close the menu"
              className="flex size-12 items-center justify-center text-lg text-dim outline-none hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
            >
              <XIcon aria-hidden />
            </DialogPrimitive.Close>
          </div>
          <ToolMenu touch />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

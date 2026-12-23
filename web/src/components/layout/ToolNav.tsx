import { ToolMenu } from './ToolMenu'

/** The tool menu down the left of a wide screen, always in reach. */
export function ToolNav() {
  return (
    <aside
      aria-label="Tools"
      className="hidden w-[212px] shrink-0 border-r border-line bg-panel lg:block xl:w-[244px]"
    >
      {/*
       * Sticky between the two pinned bars. The cap has to allow for both (44px
       * and 36px), or a long group would scroll the whole page.
       */}
      <div className="sticky top-11 flex max-h-[calc(100dvh-80px)] min-h-0 flex-col">
        <ToolMenu />
      </div>
    </aside>
  )
}

import { Link, NavLink } from 'react-router'
import { CoffeeIcon } from '@phosphor-icons/react'
import { SUPPORT_URL } from '@/lib/links'
import { onlyFirstClick } from '@/lib/singleClick'
import { cn } from '@/lib/utils'

/** The name, its K cut from a page with the corner folded; the rest is in the font of the headlines. */
function LogoMark() {
  return (
    <svg
      role="img"
      aria-label="Klyro"
      viewBox="0 -740 2439 960"
      // the y hangs below the line, so the middle of the letters is not that of the drawing
      className="relative top-[3px] h-[27px] w-auto shrink-0"
    >
      <g transform="translate(0 -740) scale(37)">
        <path
          fill="currentColor"
          d="M0 0H6V6L10.6 0H12.2V7.8H17L15.4 10L20 20H12.9L9.7 13L6 17.4V20H0Z"
        />
        <path className="fill-primary" d="M14 0L20 6H14Z" />
      </g>
      <path
        fill="currentColor"
        transform="translate(759 0)"
        d="M283 0L216 0Q140 0 104.5 -37Q69 -74 69 -144L69 -740L217 -740L217 -115L283 -115L283 0ZM582 -280L659 -525L797 -525L595 81Q582 121 561.5 147.5Q541 174 510 187Q479 200 434 200L342 200L342 85L441 85L459 27L275 -525L422 -525L499 -280L537 -128L543 -128L582 -280ZM992 0L844 0L844 -525L992 -525L992 -411L997 -411Q1003 -440 1019 -466Q1035 -492 1062.5 -508.5Q1090 -525 1131 -525L1157 -525L1157 -387L1120 -387Q1077 -387 1048.5 -379.5Q1020 -372 1006 -355Q992 -338 992 -307L992 0ZM1428 12Q1351 12 1296 -21.5Q1241 -55 1211.5 -117Q1182 -179 1182 -263Q1182 -348 1211.5 -409Q1241 -470 1296 -503.5Q1351 -537 1428 -537Q1505 -537 1560 -503.5Q1615 -470 1644.5 -409Q1674 -348 1674 -263Q1674 -179 1644.5 -117Q1615 -55 1560 -21.5Q1505 12 1428 12ZM1428 -105Q1472 -105 1496 -132.5Q1520 -160 1520 -209L1520 -316Q1520 -366 1496 -393Q1472 -420 1428 -420Q1385 -420 1360.5 -393Q1336 -366 1336 -316L1336 -209Q1336 -160 1360.5 -132.5Q1385 -105 1428 -105Z"
      />
    </svg>
  )
}

export function Logo({ to = '/console' }: { to?: string }) {
  return (
    <Link
      to={to}
      className="flex items-center gap-[13px] py-1.5 text-foreground hover:text-foreground"
    >
      <LogoMark />
      {/* decorative, and the first thing to go: the nav needs the room below lg */}
      <span className="hidden text-[12px] leading-none tracking-[0.02em] whitespace-nowrap text-dim lg:inline">
        FILE APPARATUS · v{__APP_VERSION__}
      </span>
    </Link>
  )
}

/* 11px type leaves a 11px box, so the padding is what carries these to the 24px
   minimum target size rather than the text. */
const hit = 'inline-flex items-center px-1.5 py-[7px]'

const navClass = ({ isActive }: { isActive: boolean }) =>
  cn(hit, 'text-faint hover:text-foreground', isActive && 'text-foreground')

export function TopBar({
  onOpenTools,
  onOpenPalette,
}: {
  onOpenTools: () => void
  onOpenPalette: () => void
}) {
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
  return (
    <header
      // the second click of a double one on the panel's x lands here, meant for nothing
      onClickCapture={onlyFirstClick}
      className="sticky top-0 z-20 flex h-11 shrink-0 items-center justify-between border-b border-line bg-card px-[18px]"
    >
      <Logo />
      <nav className="flex items-center gap-2.5 text-[12px] leading-none tracking-[0.04em]">
        {/* on a phone there is no rail and no Ctrl-K, so this is the way in */}
        <button
          type="button"
          data-open-tools
          onClick={onOpenTools}
          className={cn(
            hit,
            'min-h-11 text-faint hover:text-foreground sm:px-2.5 lg:min-h-0 lg:px-1.5',
          )}
        >
          TOOLS
        </button>
        <NavLink to="/privacy" className={navClass}>
          PRIVACY
        </NavLink>
        {/* a link, not a request: nothing is fetched until someone clicks */}
        {SUPPORT_URL && (
          <a
            href={SUPPORT_URL}
            target="_blank"
            rel="noreferrer"
            className={cn(hit, 'gap-1.5 text-faint hover:text-foreground')}
            title="Buy me a coffee"
          >
            <CoffeeIcon className="size-[15px]" weight="regular" aria-hidden />
            <span className="hidden sm:inline">BUY ME A COFFEE</span>
            <span className="sr-only sm:hidden">Buy me a coffee</span>
          </a>
        )}
        <button
          type="button"
          onClick={onOpenPalette}
          // a phone has no Ctrl key, and TOOLS is right there
          className="hidden items-center border border-line-strong px-[7px] py-[6px] text-primary-hover transition-colors hover:border-primary sm:inline-flex"
          aria-label="Open command palette"
        >
          {isMac ? '⌘K' : 'CTRL K'}
        </button>
      </nav>
    </header>
  )
}

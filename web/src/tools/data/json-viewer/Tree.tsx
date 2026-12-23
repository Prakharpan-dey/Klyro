import { useEffect, useState } from 'react'
import { CaretDownIcon, CaretRightIcon } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import type { useJsonTree } from '@/hooks/useJsonTree'
import type { Branch } from '@/ops/data/json/tree'

/** Values fetched at a time; a list can hold a million. */
const STEP = 100
/** How deep small things among few others are unfolded to begin with. */
const OPEN_DEPTH = 2
const SMALL = 12

const placeOf = (at: number[]) => at.join('.')

interface TreeProps {
  ask: NonNullable<ReturnType<typeof useJsonTree>>
  selected: number[] | undefined
  onSelect: (at: number[]) => void
  onError: (message: string) => void
}

/** What is inside one value, fetched when it is first unfolded. */
export function Inside({ at, size, ...tree }: TreeProps & { at: number[]; size: number }) {
  const [items, setItems] = useState<Branch[]>()
  const [wanted, setWanted] = useState(STEP)
  const { ask, onError } = tree
  const place = placeOf(at)

  useEffect(() => {
    let live = true
    ask('treeBranches', { at, from: 0, count: wanted }).then(
      (found) => live && setItems(found),
      (err: Error) => live && onError(err.message),
    )
    return () => {
      live = false
    }
    // `at` is a new list each time but the same place
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask, place, wanted, onError])

  if (!items) return <p className="py-1 pl-5 font-sans text-[12px] text-faint">Reading…</p>
  const left = size - items.length
  return (
    <ul className={cn(at.length > 0 && 'ml-[9px] border-l border-line-soft pl-3')}>
      {items.map((branch) => (
        <Row key={placeOf(branch.at)} branch={branch} few={size <= SMALL} {...tree} />
      ))}
      {left > 0 && (
        <li>
          <button
            type="button"
            onClick={() => setWanted((now) => now + STEP * 5)}
            className="py-1 pl-5 font-sans text-[12px] text-primary outline-none hover:underline focus-visible:underline"
          >
            Show more · {left.toLocaleString('en')} left
          </button>
        </li>
      )}
    </ul>
  )
}

function Row({ branch, few, ...tree }: TreeProps & { branch: Branch; few: boolean }) {
  const { at, label, kind, size, text } = branch
  const holds = kind === 'object' || kind === 'list'
  const [open, setOpen] = useState(few && size > 0 && size <= SMALL && at.length < OPEN_DEPTH)
  const chosen = tree.selected !== undefined && placeOf(tree.selected) === placeOf(at)

  return (
    <li>
      <div className="flex items-start">
        {size > 0 ? (
          <button
            type="button"
            aria-expanded={open}
            aria-label={`${open ? 'Fold' : 'Unfold'} ${label}`}
            onClick={() => setOpen(!open)}
            className="flex size-6 shrink-0 items-center justify-center text-dim outline-none hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
          >
            {open ? <CaretDownIcon className="size-3" /> : <CaretRightIcon className="size-3" />}
          </button>
        ) : (
          <span className="size-6 shrink-0" />
        )}
        <button
          type="button"
          aria-pressed={chosen}
          onClick={() => tree.onSelect(at)}
          className={cn(
            'min-w-52 flex-1 truncate px-1 py-[3px] text-left font-mono text-[12px] outline-none hover:bg-raised focus-visible:ring-1 focus-visible:ring-ring',
            chosen && 'bg-primary/15',
          )}
        >
          <span className="text-primary">{label}</span>
          <span className="text-faint">: </span>
          {holds ? (
            <span className="text-dim">
              {kind === 'list'
                ? `[ ${size.toLocaleString('en')} ]`
                : `{ ${size.toLocaleString('en')} }`}
            </span>
          ) : (
            <span className={kind === 'text' ? 'text-foreground' : 'text-local'}>{text}</span>
          )}
        </button>
      </div>
      {open && size > 0 && <Inside at={at} size={size} {...tree} />}
    </li>
  )
}

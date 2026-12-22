import { memo } from 'react'
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  PlusIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { checkRow, leadsElsewhere, type Move, type Row } from './tree'

export type RowAction = Move | 'add' | 'delete'

const ACTIONS: { action: RowAction; label: string; Icon: typeof ArrowUpIcon }[] = [
  { action: 'up', label: 'Move up', Icon: ArrowUpIcon },
  { action: 'down', label: 'Move down', Icon: ArrowDownIcon },
  { action: 'out', label: 'Move out one level', Icon: ArrowLeftIcon },
  { action: 'in', label: 'Nest under the one above', Icon: ArrowRightIcon },
  { action: 'add', label: 'Add a bookmark after', Icon: PlusIcon },
  { action: 'delete', label: 'Delete', Icon: TrashIcon },
]

interface BookmarkRowProps {
  row: Row
  pageCount: number
  /** possible moves as letters, e.g. "up,in"; a string so memo can compare it */
  moves: string
  /** how many bookmarks are nested in this one */
  nested: number
  disabled: boolean
  onEdit: (id: number, change: { title?: string; page?: string }) => void
  onAction: (id: number, action: RowAction) => void
}

export const BookmarkRow = memo(function BookmarkRow({
  row,
  pageCount,
  moves,
  nested,
  disabled,
  onEdit,
  onAction,
}: BookmarkRowProps) {
  const problems = checkRow(row, pageCount)
  const possible = moves.split(',')
  const name = row.title.trim() || 'untitled bookmark'
  const elsewhere = leadsElsewhere(row) && !row.page.trim()
  const noteId = `bookmark-note-${row.id}`
  const problem = [problems.title, problems.page].filter(Boolean).join(' · ')
  // deep levels stop moving right, or the title would have no room on a phone
  const indent = Math.min(row.depth, 6) * 14

  return (
    <li data-row={row.id} className="bg-well py-2 pr-2.5" style={{ paddingLeft: 10 + indent }}>
      <div className="flex flex-wrap items-center gap-1.5">
        <Input
          data-control="title"
          value={row.title}
          disabled={disabled}
          onChange={(e) => onEdit(row.id, { title: e.target.value })}
          aria-label={`Title, level ${row.depth + 1}`}
          aria-invalid={Boolean(problems.title)}
          aria-describedby={problem || elsewhere ? noteId : undefined}
          className="h-8 min-w-[150px] flex-1 font-sans text-[13px]"
        />
        <Input
          data-control="page"
          value={row.page}
          disabled={disabled}
          onChange={(e) => onEdit(row.id, { page: e.target.value })}
          inputMode="numeric"
          placeholder={elsewhere ? '—' : 'page'}
          aria-label={`Page for ${name}`}
          aria-invalid={Boolean(problems.page)}
          aria-describedby={problem || elsewhere ? noteId : undefined}
          className="h-8 w-14 text-center"
        />
        <div role="group" aria-label={`Change ${name}`} className="flex">
          {ACTIONS.map(({ action, label, Icon }) => {
            const full =
              action === 'delete' && nested ? `${label}, with the ${nested} nested in it` : label
            return (
              <Button
                key={action}
                data-control={action}
                variant="ghost"
                size="icon"
                title={full}
                aria-label={`${full}: ${name}`}
                disabled={
                  disabled ||
                  (action !== 'add' && action !== 'delete' && !possible.includes(action))
                }
                onClick={() => onAction(row.id, action)}
              >
                <Icon />
              </Button>
            )
          })}
        </div>
      </div>
      {(problem || elsewhere) && (
        <p
          id={noteId}
          className={`mt-1 readout text-[10px] normal-case ${problem ? 'text-destructive' : 'text-faint'}`}
        >
          {problem || 'Opens no page in this file. It stays as it is unless you type a page.'}
        </p>
      )}
    </li>
  )
})

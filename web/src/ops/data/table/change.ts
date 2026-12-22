import { cleanTable, type CleanOptions } from './clean'
import { arrangeColumns, type NewColumn } from './columns'
import { dedupeTable, type DedupeOptions } from './dedupe'
import type { NamedTable } from './header'
import { viewTable, type ViewOptions } from './view'

/** One thing done to a whole table; each CSV tool is a page around one of these. */
export type Change =
  | { kind: 'view'; options: ViewOptions }
  | { kind: 'clean'; options: CleanOptions }
  | { kind: 'dedupe'; options: DedupeOptions }
  | { kind: 'columns'; plan: NewColumn[] }

export interface Changed extends NamedTable {
  /** what was done, for beside the result */
  summary: string
}

const n = (count: number) => count.toLocaleString('en')
const rowsOf = (count: number) => `${n(count)} ${count === 1 ? 'row' : 'rows'}`

export function changeTable(table: NamedTable, change: Change): Changed {
  switch (change.kind) {
    case 'view': {
      const made = viewTable(table, change.options)
      const summary =
        made.rows.length === table.rows.length
          ? rowsOf(made.rows.length)
          : `${n(made.rows.length)} of ${rowsOf(table.rows.length)}`
      return { ...made, summary }
    }
    case 'clean': {
      const { done, ...made } = cleanTable(table, change.options)
      return { ...made, summary: done.join(' · ') || 'Nothing needed cleaning' }
    }
    case 'dedupe': {
      const { repeated, ...made } = dedupeTable(table, change.options)
      const summary = !repeated
        ? 'No repeated rows'
        : change.options.show === 'unique'
          ? `${rowsOf(repeated)} removed · ${n(made.rows.length)} left`
          : `${rowsOf(made.rows.length)} that repeat`
      return { ...made, summary }
    }
    case 'columns': {
      const made = arrangeColumns(table, change.plan)
      const columns = made.names.length
      return {
        ...made,
        summary: `${rowsOf(made.rows.length)} · ${n(columns)} ${columns === 1 ? 'column' : 'columns'}`,
      }
    }
  }
}

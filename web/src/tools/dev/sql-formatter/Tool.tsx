import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { SelectBox } from '@/components/tool/SelectBox'
import { TextToolLayout } from '@/components/tool/TextToolLayout'
import { SQL_KINDS, type SqlKind, type SqlStyle } from '@/ops/dev/format/sql'
import { IndentField, type Indent } from '../_shared/IndentField'
import { meta } from './meta'

export default function SqlFormatterTool() {
  const [kind, setKind] = useState<SqlKind>('sql')
  const [words, setWords] = useState<SqlStyle['words']>('preserve')
  const [indent, setIndent] = useState<Indent>('2')

  return (
    <TextToolLayout
      meta={meta}
      job="sql"
      options={{ kind, words, indent }}
      pastedName="query.sql"
      pasteLabel="Or paste the SQL"
      placeholder="select name, count(*) from orders where paid = 1 group by name"
      intakeHint="A .sql file. Or paste the query instead."
      empty="Add a file or paste a query, and it shows here laid out."
      runLabel="SAVE TIDY SQL"
      before={
        <Field label="Database" htmlFor="sf-kind">
          <SelectBox id="sf-kind" value={kind} onChange={setKind} options={[...SQL_KINDS]} />
        </Field>
      }
      after={
        <>
          <Field label="SQL words">
            <Segmented
              label="SQL words"
              value={words}
              onChange={setWords}
              options={[
                { value: 'preserve', label: 'As typed' },
                { value: 'upper', label: 'SELECT' },
                { value: 'lower', label: 'select' },
              ]}
              className="[&_button]:normal-case"
            />
            {words !== 'preserve' && (
              <p className="font-sans text-[12px] leading-relaxed text-faint">
                {kind === 'clickhouse' || kind === 'bigquery'
                  ? 'Capitals matter in this database, so its words stay as typed.'
                  : 'A table or column named like an SQL word, such as Groups or Date, changes too unless it is in quotes.'}
              </p>
            )}
          </Field>
          <IndentField value={indent} onChange={setIndent} />
        </>
      }
    />
  )
}

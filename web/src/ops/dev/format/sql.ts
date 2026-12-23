import type { SqlLanguage } from 'sql-formatter'
import { placeOf } from '../../data/json/parse'
import { mistake } from '../made'

export const SQL_KINDS = [
  { value: 'sql', label: 'Standard SQL' },
  { value: 'postgresql', label: 'PostgreSQL' },
  { value: 'mysql', label: 'MySQL' },
  { value: 'mariadb', label: 'MariaDB' },
  { value: 'sqlite', label: 'SQLite' },
  { value: 'transactsql', label: 'SQL Server' },
  { value: 'plsql', label: 'Oracle' },
  { value: 'bigquery', label: 'BigQuery' },
  { value: 'snowflake', label: 'Snowflake' },
  { value: 'redshift', label: 'Redshift' },
  { value: 'spark', label: 'Spark' },
  { value: 'hive', label: 'Hive' },
  { value: 'trino', label: 'Trino' },
  { value: 'duckdb', label: 'DuckDB' },
  { value: 'clickhouse', label: 'ClickHouse' },
  { value: 'db2', label: 'Db2' },
] as const satisfies { value: SqlLanguage; label: string }[]

export type SqlKind = (typeof SQL_KINDS)[number]['value']

export interface SqlStyle {
  kind: SqlKind
  words: 'preserve' | 'upper' | 'lower'
  indent: '2' | '4' | 'tab'
}

export async function formatSql(text: string, { kind, words, indent }: SqlStyle): Promise<string> {
  // the words that end a statement change halfway, which no formatter here can follow
  const switched = (
    /^(?:mysql|mariadb)$/.test(kind)
      ? /^[ \t]*delimiter[ \t]+\S+[ \t]*$/im
      : /^[ \t]*delimiter[ \t]+(?:\$\$|\/\/|;;|\|\|)[ \t]*$/im
  ).exec(text)
  if (switched) {
    const { line, column } = placeOf(text, switched.index)
    throw mistake('A script that changes its DELIMITER cannot be laid out safely', line, column)
  }
  const { format } = await import('sql-formatter')
  // here Events and EVENTS are two tables, and String is the only spelling of that type
  const fixed = kind === 'clickhouse' || kind === 'bigquery'
  try {
    return `${format(text, {
      language: kind,
      keywordCase: fixed ? 'preserve' : words,
      dataTypeCase: fixed ? 'preserve' : words,
      tabWidth: indent === 'tab' ? 2 : Number(indent),
      useTabs: indent === 'tab',
      linesBetweenQueries: 1,
    })}\n`
  } catch (err) {
    const [first] = (err instanceof Error ? err.message : String(err)).split('\n')
    const place = /at line (\d+) column (\d+)/.exec(first)
    if (!place) throw new Error(first, { cause: err })
    const near = /"([^"]*)/.exec(first)?.[1].trim().slice(0, 30)
    throw mistake(
      near ? `This SQL could not be read near "${near}"` : 'This SQL ends too early',
      Number(place[1]),
      Number(place[2]),
    )
  }
}

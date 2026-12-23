import { describe, expect, it } from 'vitest'
import { nameColumns } from '../table/header'
import { readTable } from '../table/read'
import { tableToSql, type SqlOptions } from './sql'

const base: SqlOptions = { dialect: 'postgres', table: 't', create: true, emptyIsNull: true }
const sql = (text: string, options: Partial<SqlOptions> = {}) => {
  const { parts, notes } = tableToSql(nameColumns(readTable(text, ','), true), {
    ...base,
    ...options,
  })
  return { text: parts.join(''), notes }
}

describe('tableToSql', () => {
  const text =
    "id,code,price,day,ok,note\n1,007,1.50,2026-12-22,true,it's\n2,008,10,2026-02-28,false,\n"

  it('gives each column a type that loses nothing', () => {
    expect(sql(text).text).toBe(
      [
        'BEGIN;',
        'CREATE TABLE "t" (\n  "id" INTEGER,\n  "code" TEXT,\n  "price" NUMERIC,\n  "day" DATE,\n  "ok" BOOLEAN,\n  "note" TEXT\n);\n',
        'INSERT INTO "t" ("id", "code", "price", "day", "ok", "note") VALUES',
        "  (1, '007', 1.50, '2026-12-22', TRUE, 'it''s'),",
        "  (2, '008', 10, '2026-02-28', FALSE, NULL);",
        'COMMIT;\n',
      ].join('\n'),
    )
  })

  it('speaks each database its own way', () => {
    const mysql = sql('a`b,p\n"x\\\'y",1.25\n', { dialect: 'mysql' }).text
    expect(mysql).toContain('`a``b` TEXT')
    expect(mysql).toContain('`p` DECIMAL(3, 2)')
    expect(mysql).toContain("'x\\\\''y'")
    expect(mysql).toContain('utf8mb4')
    // elsewhere a backslash is just a backslash
    expect(sql('a"b\n"x\\\'y"\n', { dialect: 'sqlite' }).text).toContain("'x\\''y'")
    expect(sql('n\n12345678901\n').text).toContain('"n" BIGINT')
  })

  it('does not take 2026-02-30 for a date', () => {
    expect(sql('d\n2026-02-30\n').text).toContain('"d" TEXT')
  })

  it('tells apart names a database would not', () => {
    const { text: made, notes } = sql('ID,id, id \n1,2,3\n')
    expect(made).toContain('("ID", "id_2", "id_3")')
    expect(notes[0]).toContain('2 column names changed')
  })

  it('writes empty text as text when asked, and leaves the table out', () => {
    const { text: made } = sql('a,n\n,\nx,1\n', { create: false, emptyIsNull: false })
    expect(made).not.toContain('CREATE')
    expect(made).toContain("('', NULL)")
  })

  it('splits long inserts', () => {
    const rows = Array.from({ length: 1201 }, (_, i) => i).join('\n')
    expect(sql(`n\n${rows}\n`).text.match(/INSERT INTO/g)).toHaveLength(3)
  })
})

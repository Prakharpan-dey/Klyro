import { PDFDocument, PDFName, PDFString } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { parseRows } from '@/ops/office/csv'
import {
  answerText,
  buildTable,
  exportFormData,
  guardFormula,
  HIDDEN_ANSWER,
  readFormAnswers,
  tableToCsv,
  type Answer,
} from './formData'

const toFile = async (doc: PDFDocument, name: string) =>
  new File([(await doc.save()) as BlobPart], name, { type: 'application/pdf' })

async function textForm(name: string, values: Record<string, string>): Promise<File> {
  const doc = await PDFDocument.create()
  const page = doc.addPage()
  for (const [key, value] of Object.entries(values)) {
    const field = doc.getForm().createTextField(key)
    field.enableMultiline()
    field.addToPage(page)
    // set directly: the standard font cannot draw every letter used here
    field.acroField.dict.set(PDFName.of('V'), PDFString.of(value))
  }
  return toFile(doc, name)
}

const table = (file: string, answers: Record<string, Answer>) =>
  buildTable([{ file, answers: new Map(Object.entries(answers)), hidden: 0 }])

describe('readFormAnswers', () => {
  it('reads every kind of field and leaves buttons out', async () => {
    const doc = await PDFDocument.create()
    const page = doc.addPage()
    const form = doc.getForm()
    const text = form.createTextField('person.name')
    text.setText('Ana')
    text.addToPage(page)
    const on = form.createCheckBox('agree')
    on.addToPage(page)
    on.check()
    form.createCheckBox('news').addToPage(page)
    const radio = form.createRadioGroup('size')
    radio.addOptionToPage('S', page)
    radio.addOptionToPage('L', page)
    radio.select('L')
    const drop = form.createDropdown('city')
    drop.addOptions(['Pune', 'Oslo'])
    drop.addToPage(page)
    drop.select('Oslo')
    const list = form.createOptionList('days')
    list.addOptions(['Mon', 'Tue', 'Wed'])
    list.enableMultiselect()
    list.addToPage(page)
    list.select(['Mon', 'Wed'])
    form.createButton('reset').addToPage('Reset', page)

    const row = await readFormAnswers(await toFile(doc, 'a.pdf'))
    expect(Object.fromEntries(row.answers)).toEqual({
      'person.name': 'Ana',
      agree: true,
      news: false,
      size: 'L',
      city: 'Oslo',
      days: ['Mon', 'Wed'],
    })
    expect(answerText(row.answers.get('days'))).toBe('Mon; Wed')
  })

  it('never gives out the text of a password field', async () => {
    const doc = await PDFDocument.create()
    const page = doc.addPage()
    for (const name of ['pin', 'spare']) {
      const field = doc.getForm().createTextField(name)
      field.addToPage(page)
      field.enablePassword()
    }
    doc.getForm().getTextField('pin').setText('s3cret')
    const file = await toFile(doc, 'a.pdf')
    const row = await readFormAnswers(file)
    expect(row.answers.get('pin')).toBe(HIDDEN_ANSWER)
    expect(row.answers.get('spare')).toBe('')
    expect(row.hidden).toBe(1)
    for (const format of ['csv', 'json'] as const) {
      const { output } = await exportFormData([file], { format, delimiter: ',' })
      expect(await output.file.text()).not.toContain('s3cret')
    }
  })

  it('reads a form with an empty rich text field', async () => {
    const doc = await PDFDocument.create()
    const page = doc.addPage()
    const rich = doc.getForm().createTextField('notes')
    rich.addToPage(page)
    const plain = doc.getForm().createTextField('name')
    plain.addToPage(page)
    plain.setText('Ana')
    doc.getForm().updateFieldAppearances()
    rich.enableRichFormatting()
    const bytes = await doc.save({ updateFieldAppearances: false })
    const row = await readFormAnswers(new File([bytes as BlobPart], 'a.pdf'))
    expect([...row.answers]).toEqual([
      ['notes', ''],
      ['name', 'Ana'],
    ])
  })

  it('says plainly when there is no form', async () => {
    const doc = await PDFDocument.create()
    doc.addPage()
    await expect(readFormAnswers(await toFile(doc, 'plain.pdf'))).rejects.toThrow(
      'plain.pdf has no form fields',
    )
    await expect(readFormAnswers(new File(['junk'], 'bad.pdf'))).rejects.toThrow(
      'bad.pdf could not be read as a PDF',
    )
  })
})

describe('CSV', () => {
  it('survives commas, quotes and line breaks', () => {
    const answers = {
      'last, first': 'Rao, Ana',
      quote: 'she said "yes"',
      address: '1 High St\rPune\r\nIndia',
      semi: 'a;b',
      name: 'प्रिया Ł',
    }
    const csv = tableToCsv(table('a,b.pdf', answers))
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toContain('"she said ""yes"""')
    expect(parseRows(csv.slice(1), ',')).toEqual([
      ['File name', 'last, first', 'quote', 'address', 'semi', 'name'],
      ['a,b.pdf', 'Rao, Ana', 'she said "yes"', '1 High St\nPune\nIndia', 'a;b', 'प्रिया Ł'],
    ])
    expect(parseRows(tableToCsv(table('a', answers), ';').slice(1), ';')[1][4]).toBe('a;b')
  })

  it.each([
    '=1+1',
    '=HYPERLINK("http://x.test","hi")',
    '@SUM(A1)',
    '+A1',
    "-cmd|' /C calc'!A0",
    '-1+cmd|x',
    '\t=1+1',
    ' =1+1',
    '\r=1+1',
    '＝1+1',
  ])('guards %j', (value) => {
    expect(guardFormula(value)).toBe(`'${value}`)
    const cell = parseRows(tableToCsv(table('a.pdf', { x: value })).slice(1), ',')[1][1]
    expect(cell.startsWith("'")).toBe(true)
  })

  it.each([
    '-12.50',
    '-1,200',
    '- 5',
    '-£5',
    '-5%',
    '-1e5',
    '+44 20 7946 0958',
    '+1 (555) 010-9999',
    '-',
    '555-0100',
    'a=b',
    'ana@example.com',
    '',
  ])('leaves %j alone', (value) => {
    expect(guardFormula(value)).toBe(value)
  })

  it('guards field names and file names as well', () => {
    const csv = tableToCsv(table('=a.pdf', { '=b': 'c' }))
    expect(csv).toBe("\uFEFFFile name,'=b\r\n'=a.pdf,c\r\n")
  })
})

describe('exportFormData', () => {
  it('joins several forms on the union of their fields and names what it skipped', async () => {
    const a = await textForm('a.pdf', { name: 'Ana', age: '30' })
    const b = await textForm('b.pdf', { name: 'Bo', city: 'Oslo' })
    const blank = await PDFDocument.create()
    blank.addPage()
    const files = [a, await toFile(blank, 'blank.pdf'), b]

    const csv = await exportFormData(files, { format: 'csv', delimiter: ',' })
    expect(csv.output.file.name).toBe('form-answers.csv')
    expect(csv.output.warning).toContain('blank.pdf has no form fields')
    // File.text() drops the mark, so it is looked for in the bytes
    const bytes = new Uint8Array(await csv.output.file.arrayBuffer())
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
    expect((await csv.output.file.text()).replace('\uFEFF', '')).toBe(
      'File name,name,age,city\r\na.pdf,Ana,30,\r\nb.pdf,Bo,,Oslo\r\n',
    )

    const json = await exportFormData(files, { format: 'json', delimiter: ',' })
    expect(JSON.parse(await json.output.file.text())).toEqual([
      { file: 'a.pdf', answers: { name: 'Ana', age: '30' } },
      { file: 'b.pdf', answers: { name: 'Bo', city: 'Oslo' } },
    ])
  })
})

import { describe, expect, it } from 'vitest'
import { parseJson } from '../json/parse'
import { jsonToTypes } from './typescript'

const types = (json: string, style: 'interface' | 'type' = 'interface', root = 'Root') =>
  jsonToTypes(parseJson(json).value, { root, style })

describe('jsonToTypes', () => {
  it('makes sometimes-missing fields optional and mixed ones a union', () => {
    expect(types('[{"id":1,"name":"a"},{"id":"x","name":null,"admin":true}]').text).toBe(
      'export type Root = RootItem[]\n\nexport interface RootItem {\n  id: string | number\n  name: string | null\n  admin?: boolean\n}\n',
    )
  })

  it('names nested objects after their key, one of a list in the singular', () => {
    const { text } = types(
      '{"user-info":{"a":1},"cities":[{"b":1}],"tags":["x",null],"none":[]}',
      'type',
    )
    expect(text).toContain('export type Root = {')
    expect(text).toContain('"user-info": UserInfo')
    expect(text).toContain('cities: City[]')
    expect(text).toContain('tags: (string | null)[]')
    expect(text).toContain('none: unknown[]')
  })

  it('shares equal shapes, and keeps different ones of one name apart', () => {
    const { text } = types(
      '{"from":{"x":1},"to":{"x":2},"a":{"item":{"p":1}},"b":{"item":{"q":1}}}',
    )
    expect(text).toContain('from: From\n  to: From')
    expect(text).toContain('interface Item {')
    expect(text).toContain('interface Item2 {')
  })

  it('keeps the outer name for the outer type', () => {
    const { text } = types('{"root":{"x":1}}')
    expect(text).toBe(
      'export interface Root {\n  root: Root2\n}\n\nexport interface Root2 {\n  x: number\n}\n',
    )
  })

  it('stays clear of names the language has', () => {
    expect(types('{"date":{"x":1},"1st":{"y":1}}').text).toMatch(/Date2[\s\S]*Type1st/)
  })

  it('handles plain values and warns about numbers JavaScript rounds', () => {
    expect(types('5').text).toBe('export type Root = number\n')
    expect(types('{}').text).toBe('export type Root = Record<string, never>\n')
    expect(types('[12345678901234567890]').notes[0]).toContain('1 number is too long')
  })
})

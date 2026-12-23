import { Lexer, parseAllDocuments, type Document } from 'yaml'
import { yamlToJson } from '../../data/convert/yaml'
import { printJson } from '../../data/json/print'

/**
 * Even spacing for a YAML file, with its comments, order and blank lines kept.
 *
 * Every value is read as plain text, or 1.50 would come back as 1.5 and long
 * numbers shorter. What the file means is then read before and after, and if
 * anything at all differs the result is not handed out.
 */
export function formatYaml(text: string, indent: number): string {
  // a mistake is reported by the reader the converters use, with its place
  const before = meaning(text)
  const documents = parseAllDocuments(text, { schema: 'failsafe' }) as Document.Parsed[]
  const versions = text.match(/^%YAML\s/gm)?.length ?? 0
  const atTop = documents[0].directives?.yaml.explicit

  let made = ''
  documents.forEach((document, i) => {
    // the version named at the top holds for the rest, and is not said again
    if (i && atTop && versions < 2 && document.directives) document.directives.yaml.explicit = false
    const written = document.toString({ indent, lineWidth: 0 })
    const marked = /^(%|---(\s|$))/.test(written)
    if (i && written.startsWith('%') && !made.endsWith('...\n')) made += '...\n'
    if (i && !marked && !made.endsWith('...\n')) made += '---\n'
    made += written.endsWith('\n') ? written : `${written}\n`
  })
  // a tag with nothing after it is written with a space at the end, but the
  // same can be part of a text, and then it stays
  const trimmed = made.replace(/^(\s*(?:- |[^\s'"#|>]+: )+!\S*) $/gm, '$1')
  const same = [trimmed, made].find((each) => {
    try {
      return meaning(each) === before
    } catch {
      // unreadable is as good a reason to hold it back as a different value
      return false
    }
  })
  if (same === undefined) {
    throw new Error('This YAML could not be tidied without changing what it says, so it was left')
  }
  if (comments(same) !== comments(text)) {
    throw new Error(
      'This YAML could not be tidied without losing a comment, so it was left. One that stands alone just before --- is the usual reason',
    )
  }
  return same
}

/** Every comment in order; a text that starts with # is not one. */
function comments(text: string): string {
  const out: string[] = []
  let scalar = false
  for (const token of new Lexer().lex(text)) {
    if (!scalar && token.startsWith('#')) out.push(token.trimEnd())
    scalar = token === '\u001f'
  }
  return out.join('\n')
}

const meaning = (text: string) => printJson(yamlToJson(text).value, { indent: 0 })

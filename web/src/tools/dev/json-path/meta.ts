import type { ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: 'json-path',
  code: 'DEV-15',
  title: 'JSONPath',
  summary: 'Pull values out of JSON with a path.',
  category: 'dev',
  group: 'Test',
  words: 'json path query finder tester extract jsonpath evaluator filter search',
  alsoIn: ['data'],
  accept: ['application/json', '.json', '.jsonl', '.ndjson', 'text/plain'],
  multiple: true,
}

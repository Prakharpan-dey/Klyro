import { describe, expect, it } from 'vitest'
import { linkNumber, linkSize } from '@/lib/linkSetting'
import { tools } from '@/tools/registry'
import { jobs, results } from './landingData'

describe('links on the home page', () => {
  it.each([...jobs, ...results].map(({ to }) => to))(
    '%s leads to a tool and a setting it takes',
    (to) => {
      const { pathname, search } = new URL(to, 'https://example.org')
      expect(tools.map(({ slug }) => `/tools/${slug}`)).toContain(pathname)
      if (!search) return
      const taken =
        linkNumber(search, 'kb', [20, 500_000]) ??
        linkNumber(search, 'mb', [0.2, 4000]) ??
        linkSize(search)
      expect(taken).toBeDefined()
    },
  )
})

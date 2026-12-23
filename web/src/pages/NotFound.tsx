import { useEffect } from 'react'
import { Link } from 'react-router'
import { Panel } from '@/components/console/Panel'

export function NotFound() {
  // the tab should not keep the last page's name over a page that is not there
  useEffect(() => {
    document.title = 'Not found | Klyro'
    // the host answers every address with the app, so only this tells a search engine
    const robots = document.createElement('meta')
    robots.name = 'robots'
    robots.content = 'noindex'
    document.head.append(robots)
    return () => robots.remove()
  }, [])

  return (
    <Panel label="404 · Not found" className="mx-auto max-w-xl">
      <p className="mt-4 font-sans text-sm text-soft">
        There is nothing at this address. <Link to="/console">Back to the console</Link>.
      </p>
    </Panel>
  )
}

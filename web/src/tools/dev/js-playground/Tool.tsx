import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { PlayIcon, StopIcon } from '@phosphor-icons/react'
import { CopyButton } from '@/components/tool/CopyButton'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint } from '@/components/tool/LiveText'
import { SourceBox } from '@/components/tool/SourceBox'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import frameScript from '@/ops/dev/play/frame.js?url&no-inline'
import { framePage, ownLine, readMessage, wrapCode, type PlayLine } from '@/ops/dev/play/play'
import { meta } from './meta'

const EXAMPLE = `const prices = [250, 99, 1200]
const total = prices.reduce((sum, price) => sum + price, 0)

console.log('Total:', total)
console.table(prices.map((price) => ({ price, share: Math.round((price / total) * 100) + '%' })))

await new Promise((done) => setTimeout(done, 500))
console.log('Half a second later')`

/** What was written stays while the tab is open, also when another tool is used in between. */
const kept = { code: EXAMPLE }

/** Long enough for real work, and short enough that a forgotten loop does not heat the device. */
const MOST_SECONDS = 60
/** What a page can show and still be scrolled. */
const MOST_LINES = 2000
const MOST_SIGNS = 1_000_000

type State = 'idle' | 'running' | 'ended' | 'stopped' | 'late' | 'broken' | 'refused' | 'toomuch'

const SAYS: Record<State, string> = {
  idle: 'Not run yet',
  running: 'Running',
  ended: 'Done',
  stopped: 'Stopped',
  late: `Stopped after ${MOST_SECONDS} seconds`,
  broken: 'Ended with an error',
  toomuch: 'Stopped, as it said far too much',
  refused: 'Not run: this browser would not open the sealed frame',
}

export default function JsPlaygroundTool() {
  const [code, setCode] = useState(kept.code)
  useEffect(() => {
    kept.code = code
  }, [code])
  const [lines, setLines] = useState<PlayLine[]>([])
  const [state, setState] = useState<State>('idle')
  const [flood, setFlood] = useState(false)
  /** a fresh frame each time, so that nothing of the last run is left in it */
  const [job, setJob] = useState<{ run: number; code: string }>()
  const frame = useRef<HTMLIFrameElement>(null)

  useEffect(() => {
    if (!job) return
    // many lines can come at once, and drawing each by itself would freeze the page
    let waiting: PlayLine[] = []
    let started = false
    let count = 0
    let size = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    const flush = () => {
      timer = undefined
      const next = waiting
      waiting = []
      setLines((old) => [...old, ...next])
    }
    const hear = ({ data, source }: MessageEvent) => {
      if (!frame.current || source !== frame.current.contentWindow) return
      const message = readMessage(data)
      if (!message) return
      if (message.kind === 'ready') {
        if (started) return
        started = true
        clearTimeout(sealed)
        // the frame has no origin that could be named here
        frame.current.contentWindow?.postMessage({ run: job.run, code: wrapCode(job.code) }, '*')
        return
      }
      if (message.run !== job.run) return
      if (message.kind === 'end') setState((old) => (old === 'running' ? 'ended' : old))
      else if (message.kind === 'failed') setState('broken')
      else if (message.kind === 'toomuch') {
        setState('toomuch')
        setJob(undefined)
      } else if (message.kind === 'flood') setFlood(true)
      else if (message.kind === 'clear') {
        waiting = []
        count = 0
        size = 0
        setFlood(false)
        setLines([])
      } else {
        const { kind, text, line } = message as PlayLine
        count++
        size += text.length
        if (count > MOST_LINES || size > MOST_SIGNS) {
          setFlood(true)
          return
        }
        waiting.push({ kind, text: text.replace(/^Uncaught /, ''), line: ownLine(line, job.code) })
        timer ??= setTimeout(flush, 50)
      }
    }
    const sealed = setTimeout(() => {
      setState('refused')
      setJob(undefined)
    }, 5000)
    const late = setTimeout(() => {
      // what has ended by itself keeps its word, and only what is left of it is put away
      setState((old) => (old === 'running' ? 'late' : old))
      setJob(undefined)
    }, MOST_SECONDS * 1000)
    addEventListener('message', hear)
    return () => {
      removeEventListener('message', hear)
      clearTimeout(late)
      clearTimeout(sealed)
      clearTimeout(timer)
      if (waiting.length) flush()
    }
  }, [job])

  const run = useCallback(() => {
    setLines([])
    setFlood(false)
    setState('running')
    setJob((old) => ({ run: (old?.run ?? 0) + 1, code }))
  }, [code])
  const stop = () => {
    setState('stopped')
    // without its frame the worker is ended by the browser, whatever it is doing
    setJob(undefined)
  }
  const onKeys = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return
    event.preventDefault()
    run()
  }
  const text = lines.map((line) => line.text).join('\n')

  return (
    <LiveLayout
      meta={meta}
      stacked
      settings={
        <div className="flex flex-col gap-4" onKeyDown={onKeys}>
          <SourceBox
            label="JavaScript"
            value={code}
            onChange={setCode}
            rows={14}
            accept=".js,.mjs,.txt,text/javascript"
            placeholder="console.log('Hello')"
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={run} className="tracking-[0.12em]">
              <PlayIcon data-icon="inline-start" weight="fill" />
              RUN
            </Button>
            <Button variant="outline" onClick={stop} disabled={!job} className="tracking-[0.12em]">
              <StopIcon data-icon="inline-start" weight="fill" />
              STOP
            </Button>
            <span className="font-sans text-[12px] text-faint">Ctrl + Enter also runs it</span>
          </div>
        </div>
      }
      resultLabel="B · Console"
      resultMeta={
        <span
          role="status"
          className={cn(
            state === 'running' ? 'text-primary' : state === 'ended' ? 'text-local' : 'text-dim',
            state === 'broken' && 'text-destructive',
          )}
        >
          {SAYS[state]}
        </span>
      }
      footnote="Run in a sealed frame in this tab"
    >
      {job && (
        <iframe
          key={job.run}
          ref={frame}
          title="Where the code runs"
          // scripts and nothing else: no origin, so no storage and no way into this page
          sandbox="allow-scripts"
          srcDoc={framePage(new URL(frameScript, location.origin).href)}
          className="hidden"
        />
      )}
      {lines.length ? (
        <>
          <div
            role="log"
            aria-label="What the code said"
            tabIndex={0}
            className="mt-3.5 max-h-[520px] overflow-auto border border-line-soft outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {lines.map((line, i) => (
              <pre
                key={i}
                className={cn(
                  'border-b border-line-soft px-3 py-1.5 font-mono text-[12px] leading-relaxed last:border-0',
                  // columns only stay columns when their lines are not broken
                  line.kind === 'table'
                    ? 'overflow-x-auto whitespace-pre'
                    : 'break-words whitespace-pre-wrap',
                  line.kind === 'error'
                    ? 'text-destructive'
                    : line.kind === 'warn'
                      ? 'text-egress'
                      : 'text-soft',
                )}
              >
                {line.text}
                {line.line !== undefined && (
                  <span className="text-faint">{`  (line ${line.line})`}</span>
                )}
              </pre>
            ))}
          </div>
          {/\b(?:document|window|alert|prompt|confirm|localStorage|sessionStorage) is not defined/.test(
            text,
          ) && (
            <Hint>
              There is no page here that code could use, so document, window, alert and stored data
              are missing on purpose. For trying HTML, there is the HTML Viewer.
            </Hint>
          )}
          {/unsafe-eval|EvalError/.test(text) && (
            <Hint>
              eval and new Function are switched off on this site, for your safety. Write the code
              out instead.
            </Hint>
          )}
          <div className="mt-2 flex items-center justify-between gap-3 readout text-[10px] text-faint">
            <span className="normal-case">
              {flood && 'Only the start of it is shown, as it said too much for one page.'}
            </span>
            <CopyButton value={text} label="what the code said">
              COPY
            </CopyButton>
          </div>
        </>
      ) : (
        <Hint>
          {state === 'ended'
            ? 'It ran and said nothing. console.log(…) shows a value here.'
            : 'What console.log shows appears here. The code runs apart from this page: it cannot see it, reach other sites or read anything stored here.'}
        </Hint>
      )}
    </LiveLayout>
  )
}

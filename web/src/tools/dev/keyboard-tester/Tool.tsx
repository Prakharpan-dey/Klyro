import { useEffect, useRef, useState } from 'react'
import { LiveLayout } from '@/components/tool/LiveLayout'
import { Hint } from '@/components/tool/LiveText'
import { ValueRows } from '@/components/tool/ValueRows'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { KNOWN, MAIN, PAD, SIDE, type KeySpot } from './layout'
import { meta } from './meta'

interface Pressed {
  key: string
  code: string
  keyCode: number
  side: string
  with: string
}

const SIDES = ['', 'Left', 'Right', 'Number pad']

export default function KeyboardTesterTool() {
  const [on, setOn] = useState(false)
  const [down, setDown] = useState<Set<string>>(new Set())
  const [seen, setSeen] = useState<Set<string>>(new Set())
  const [most, setMost] = useState(0)
  const [last, setLast] = useState<Pressed>()
  const escapes = useRef(0)

  useEffect(() => {
    if (!on) return
    const press = (event: KeyboardEvent) => {
      // every key belongs to the test while it runs, Tab and Space included
      event.preventDefault()
      event.stopPropagation()
      const { key, code, keyCode, location, repeat } = event
      if (repeat) return
      // the way out for those who have no mouse
      escapes.current = code === 'Escape' ? escapes.current + 1 : 0
      if (escapes.current === 2) return setOn(false)
      const place = code || key
      setLast({
        key: key === ' ' ? '" " (a space)' : key,
        code: code || 'none',
        keyCode,
        side: SIDES[location] ?? '',
        with: [
          event.ctrlKey && 'Ctrl',
          event.altKey && 'Alt',
          event.shiftKey && 'Shift',
          event.metaKey && 'Meta',
        ]
          .filter(Boolean)
          .join(' + '),
      })
      setSeen((before) => new Set(before).add(place))
      setDown((before) => {
        const next = new Set(before).add(place)
        setMost((n) => Math.max(n, next.size))
        return next
      })
    }
    const release = (event: KeyboardEvent) => {
      event.preventDefault()
      const place = event.code || event.key
      // the key that pressed Start comes up during the test and was not tested;
      // Print Screen never says more than that it came up
      if (place === 'PrintScreen') setSeen((before) => new Set(before).add(place))
      setDown((before) => {
        const next = new Set(before)
        next.delete(place)
        // a Mac never says that the others were let go while Command was held
        if (/^Meta/.test(place)) next.clear()
        return next
      })
    }
    // letting go somewhere else is never reported, so nothing stays stuck
    const leave = () => setDown(new Set())
    window.addEventListener('keydown', press, true)
    window.addEventListener('keyup', release, true)
    window.addEventListener('blur', leave)
    return () => {
      window.removeEventListener('keydown', press, true)
      window.removeEventListener('keyup', release, true)
      window.removeEventListener('blur', leave)
    }
  }, [on])

  const start = () => {
    escapes.current = 0
    setDown(new Set())
    setOn(!on)
  }
  const rows = (spots: KeySpot[][]) => (
    <div className="flex flex-col gap-[3px]">
      {spots.map((row, r) => (
        <div key={r} className="flex h-8 gap-[3px]">
          {row.map(({ code, label, width = 4 }, i) => (
            <span
              key={code || i}
              style={{ width: `calc(var(--key) * ${width / 4} + ${width / 4 - 1} * 3px)` }}
              className={cn(
                'flex shrink-0 items-center justify-center overflow-hidden text-[10px]',
                code && 'border border-line text-dim',
                seen.has(code) && 'border-local bg-local/20 text-foreground',
                down.has(code) && 'border-primary bg-primary text-primary-foreground',
              )}
            >
              {label}
            </span>
          ))}
        </div>
      ))}
    </div>
  )
  const others = [...seen].filter((code) => !KNOWN.has(code))
  const left = [...KNOWN].filter((code) => !seen.has(code)).length

  return (
    <LiveLayout
      meta={meta}
      stacked
      footnote="Seen only by this tab, and only while the test runs"
      settings={
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              onClick={start}
              className="h-auto px-5 py-3 text-[11.5px] font-semibold tracking-[0.12em]"
            >
              {on ? 'STOP' : 'START'}
            </Button>
            <Button
              variant="outline"
              disabled={!seen.size}
              onClick={() => {
                setSeen(new Set())
                setMost(0)
                setLast(undefined)
              }}
            >
              START OVER
            </Button>
            <p role="status" className="font-sans text-[13px] text-soft">
              {on
                ? 'Press any key. Esc twice stops the test.'
                : 'While the test runs, every key goes to it and does nothing else.'}
            </p>
          </div>
          <div
            role="img"
            aria-label={`A keyboard. ${seen.size} keys pressed so far, ${left} left`}
            className="@container overflow-x-auto pb-2"
          >
            <div className="flex w-max gap-3 [--key:clamp(1.7rem,calc((100cqw-1.5rem-22*3px)/22.2),2.4rem)]">
              {rows(MAIN)}
              {rows(SIDE)}
              {rows(PAD)}
            </div>
          </div>
        </>
      }
      resultLabel="B · The last key"
      resultMeta={
        seen.size ? (
          <span className="text-dim">
            {seen.size} pressed · {most} at once
          </span>
        ) : undefined
      }
    >
      {last ? (
        <>
          <ValueRows
            label="The last key"
            rows={[
              { label: 'key', value: last.key, note: 'What it types or does' },
              {
                label: 'code',
                value: last.code,
                note: 'Which key it is, whatever is printed on it',
              },
              {
                label: 'keyCode',
                value: String(last.keyCode),
                note: 'Old, but still in much code',
              },
              ...(last.side ? [{ label: 'location', value: last.side, plain: true }] : []),
              ...(last.with ? [{ label: 'Held with it', value: last.with, plain: true }] : []),
            ]}
          />
          {others.length > 0 && (
            <Hint>Also pressed, but not on the picture: {others.join(', ')}.</Hint>
          )}
        </>
      ) : (
        <Hint>Press Start and then a key, and what JavaScript sees shows here.</Hint>
      )}
      <Hint>
        The Windows or Command key, Fn, and shortcuts such as Ctrl+W can be kept by your system or
        browser and never reach a page. That does not mean the key is broken.
      </Hint>
    </LiveLayout>
  )
}

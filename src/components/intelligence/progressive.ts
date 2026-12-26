import { useEffect, useRef, useState } from 'react'

/** Rows added per step, small enough that a step never holds up a click or a scroll. */
const STEP = 10

/**
 * Long tables are built a few rows at a time. Tables whose missing rows are close
 * to the screen come first; the rest follow while the page is otherwise idle, so
 * that find-in-page and links down the page still reach every row.
 */
interface Waiting { more: () => void; near: boolean }
const waiting = new Set<Waiting>()
let scheduled = 0
let cancel = () => {}

function step() {
  scheduled = 0
  const next = [...waiting].find(item => item.near) ?? waiting.values().next().value
  next?.more()
  schedule()
}

function schedule() {
  if (!waiting.size) { cancel(); scheduled = 0; return }
  const urgency = [...waiting].some(item => item.near) ? 2 : 1
  if (scheduled >= urgency) return
  cancel()
  scheduled = urgency
  if (urgency === 1 && window.requestIdleCallback) {
    const id = window.requestIdleCallback(step, { timeout: 400 })
    cancel = () => window.cancelIdleCallback(id)
  } else {
    const id = window.setTimeout(step, urgency === 2 ? 0 : 30)
    cancel = () => window.clearTimeout(id)
  }
}

/** How many of `total` rows to build now, and the marker that stands in for the others. */
export function useProgressiveRows(total: number, initial: number) {
  // Without a page to keep responsive, everything is built at once.
  const [built, setBuilt] = useState(typeof window === 'undefined' ? total : initial)
  const marker = useRef<HTMLTableRowElement>(null)
  const done = built >= total
  useEffect(() => {
    if (done) return
    const entry: Waiting = { more: () => setBuilt(count => count + STEP), near: false }
    waiting.add(entry)
    schedule()
    const observer = window.IntersectionObserver && new IntersectionObserver(([{ isIntersecting }]) => { entry.near = isIntersecting; schedule() }, { rootMargin: '900px 0px' })
    if (marker.current) observer?.observe(marker.current)
    return () => { waiting.delete(entry); observer?.disconnect(); schedule() }
  }, [done])
  return { built: Math.min(built, total), marker }
}

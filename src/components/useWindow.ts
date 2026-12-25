// useWindow: the rows of a long list that are near the viewport, for lists of fixed-height rows scrolled with the page or with a
// scrolling element beside it. The list keeps its full height with padding, so the scroller moves as if every row were there.
import { useEffect, useRef, useState, type RefObject } from 'react'

export interface Window { from: number; to: number; padTop: number; padBottom: number }

export function useWindow(
  count: number,
  rowHeight: number,
  overscan = 10,
  scroller?: RefObject<HTMLElement | null>,
): [RefObject<HTMLUListElement | null>, Window] {
  const ref = useRef<HTMLUListElement | null>(null)
  const [range, setRange] = useState({ from: 0, to: Math.min(count, 30) })
  useEffect(() => {
    const update = () => {
      const box = scroller?.current ?? null
      const listTop = ref.current ? ref.current.getBoundingClientRect().top : 0
      const top = box ? listTop - box.getBoundingClientRect().top : listTop
      const height = box ? box.clientHeight : innerHeight
      const from = Math.max(0, Math.floor(-top / rowHeight) - overscan)
      const to = Math.min(count, Math.ceil((height - top) / rowHeight) + overscan)
      setRange((r) => (r.from === from && r.to === to ? r : { from, to: Math.max(from, to) }))
    }
    // the first measure waits for the frame: reading the layout in the effect would force the new page's whole layout inside the
    // tap's task, before its first response; the initial range already covers a phone's first view
    const first = requestAnimationFrame(update)
    const target: EventTarget = scroller?.current ?? window
    target.addEventListener('scroll', update, { passive: true })
    addEventListener('resize', update)
    return () => {
      cancelAnimationFrame(first)
      target.removeEventListener('scroll', update)
      removeEventListener('resize', update)
    }
  }, [count, rowHeight, overscan, scroller])
  return [ref, { from: range.from, to: range.to, padTop: range.from * rowHeight, padBottom: (count - range.to) * rowHeight }]
}

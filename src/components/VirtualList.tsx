// VirtualList: a long list of fixed-height rows, only the rows near the viewport drawn through useWindow; the list keeps its
// full height with padding, so the page scrolls as if every row were there.
import type { ReactNode } from 'react'

import { useWindow } from './useWindow.ts'

export function VirtualList<T>({ items, rowHeight, renderItem, getKey, label, testId, className, overscan = 10 }: {
  items: readonly T[]
  rowHeight: number
  renderItem: (item: T, index: number) => ReactNode
  getKey: (item: T, index: number) => string
  label: string
  testId: string
  className?: string
  overscan?: number
}) {
  const [ref, win] = useWindow(items.length, rowHeight, overscan)
  return (
    <ul
      ref={ref} className={className ?? 'rows m-0 list-none p-0'} aria-label={label} data-testid={testId} data-count={items.length}
      style={{ paddingTop: win.padTop, paddingBottom: win.padBottom }}
    >
      {items.slice(win.from, win.to).map((item, offset) => {
        const index = win.from + offset
        return (
          <li key={getKey(item, index)} className="box-border" style={{ height: rowHeight }}>
            {renderItem(item, index)}
          </li>
        )
      })}
    </ul>
  )
}

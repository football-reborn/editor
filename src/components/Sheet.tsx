// Sheet: the frame the game's sheets repeat: a portal, a backdrop that closes on a tap outside, focus moved in and returned on
// close, Escape closes, and a foot that stays at the sheet's bottom.
import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { trapTab } from './trap-tab.ts'

export function Sheet({ id, title, onClose, foot, overCard = false, children }: {
  id: string
  title: string
  onClose: () => void
  foot?: ReactNode
  overCard?: boolean
  children: ReactNode
}) {
  const sheet = useRef<HTMLDivElement>(null)
  const downOnBackdrop = useRef(false)
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    sheet.current?.focus()
    return () => { if (previous?.isConnected && previous !== document.body) previous.focus() }
  }, [])
  return createPortal(
    <div
      className={`sheet-backdrop${overCard ? ' sheet-over-card' : ''}`}
      onPointerDown={(e) => { downOnBackdrop.current = e.target === e.currentTarget }}
      onClick={(e) => {
        const fromBackdrop = downOnBackdrop.current && e.target === e.currentTarget
        downOnBackdrop.current = false
        if (fromBackdrop) onClose()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') { e.stopPropagation(); onClose() }
        else if (e.key === 'Tab') trapTab(e, sheet.current)
      }}
    >
      <div
        ref={sheet} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} tabIndex={-1}
        className="sheet" data-testid={`sheet-${id}`} onClick={(e) => e.stopPropagation()}
      >
        <h2 id={`${id}-title`} className="t-heading m-0 mb-3">{title}</h2>
        {children}
        {foot && <div className="sheet-foot flex flex-wrap justify-end gap-2">{foot}</div>}
      </div>
    </div>,
    document.body,
  )
}

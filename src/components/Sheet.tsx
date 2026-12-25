// Sheet: the frame the game's sheets repeat: a portal, a backdrop that closes on a tap outside, focus moved in and returned on
// close, Escape closes, and a foot that stays at the sheet's bottom.
import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function Sheet({ id, title, onClose, foot, overCard = false, children }: {
  id: string
  title: string
  onClose: () => void
  foot?: ReactNode
  overCard?: boolean
  children: ReactNode
}) {
  const sheet = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const box = sheet.current
    const target = box?.querySelector<HTMLElement>(FOCUSABLE) ?? box
    target?.focus()
    return () => { previous?.focus() }
  }, [])
  return createPortal(
    <div
      className={`sheet-backdrop${overCard ? ' sheet-over-card' : ''}`} onClick={onClose}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}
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

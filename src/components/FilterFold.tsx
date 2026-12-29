// FilterFold: a screen's filter panel folds behind one Filters button that shows how many filters are set, with optional tools
// such as a sort in the same row, and a one-line summary of the filters with Reset under it when filters are set. From 1000 px
// the bar is hidden and the panel shows whole unless a screen keeps the bar.
import { useEffect, useRef, useState, type ReactNode } from 'react'

import { t } from '../i18n/t.ts'
import type { Filters } from '../app/filters.ts'
import { trapTab } from './trap-tab.ts'

export function FilterFold({ id, filters, onReset, open: held, onOpen, sheet, tools, children }: {
  id: string
  filters: Filters
  onReset: () => void
  open?: boolean
  onOpen?: (open: boolean) => void
  sheet?: { title: string; done: string }
  tools?: ReactNode
  children: ReactNode
}) {
  const [own, setOwn] = useState(false)
  const open = held ?? own
  const setOpen = onOpen ?? setOwn
  const close = () => setOpen(false)
  const { count, summary } = filters
  const isSheet = sheet !== undefined
  const sheetRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!isSheet || !open) return undefined
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isSheet, open, setOpen])
  useEffect(() => {
    if (!isSheet || !open) return undefined
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    sheetRef.current?.focus()
    return () => { if (previous?.isConnected && previous !== document.body) previous.focus() }
  }, [isSheet, open])
  if (sheet) {
    return (
      <div className="filter-fold filter-fold-sheet" data-open={open} data-testid={`${id}-filters`}>
        <button
          type="button" className="btn filter-fold-toggle" data-testid={`btn-${id}-filters`} aria-expanded={open} aria-controls={`${id}-filters-panel`}
          aria-haspopup="dialog" aria-label={count ? `${t('filters.open')}, ${t('filters.count', { count })}` : t('filters.open')}
          onClick={() => setOpen(!open)}
        >
          {t('filters.open')}
          {count > 0 && <span className="filter-count t-data" data-testid={`${id}-filters-count`} aria-hidden="true">{count}</span>}
        </button>
        {!open && count > 0 && <p className="filter-fold-summary m-0" data-testid={`${id}-filters-summary`}>{summary}</p>}
        {open && (
          <div className="sheet-backdrop" onClick={close} onKeyDown={(e) => { if (e.key === 'Tab') trapTab(e, sheetRef.current) }}>
            <div
              ref={sheetRef} tabIndex={-1}
              className="sheet filter-sheet" role="dialog" aria-modal="true" aria-labelledby={`${id}-filters-title`}
              data-testid={`${id}-filters-sheet`} onClick={(e) => e.stopPropagation()}
            >
              <h2 id={`${id}-filters-title`} className="t-heading m-0 mb-3">{sheet.title}</h2>
              <div id={`${id}-filters-panel`} className="filter-fold-panel" data-testid={`${id}-filters-panel`}>{children}</div>
              <div className="sheet-foot filter-sheet-foot">
                {count > 0 && <button type="button" className="btn-text" data-testid={`btn-${id}-filters-reset`} onClick={onReset}>{t('filters.reset')}</button>}
                <button type="button" className="btn btn-primary" data-testid={`btn-${id}-filters-done`} onClick={close}>{sheet.done}</button>
              </div>
            </div>
          </div>
        )}
      </div>
    )
  }
  return (
    <div className="filter-fold" data-open={open} data-testid={`${id}-filters`}>
      <div className="filter-fold-bar">
        <button
          type="button" className="btn filter-fold-toggle" data-testid={`btn-${id}-filters`} aria-expanded={open} aria-controls={`${id}-filters-panel`}
          aria-label={count ? `${t('filters.open')}, ${t('filters.count', { count })}` : t('filters.open')} onClick={() => setOpen(!open)}
        >
          {t('filters.open')}
          {count > 0 && <span className="filter-count t-data" data-testid={`${id}-filters-count`} aria-hidden="true">{count}</span>}
        </button>
        {tools}
      </div>
      {!open && count > 0 && (
        <div className="filter-fold-meta">
          <p className="filter-fold-summary m-0" data-testid={`${id}-filters-summary`}>{summary}</p>
          <button type="button" className="btn-text" data-testid={`btn-${id}-filters-reset`} onClick={onReset}>{t('filters.reset')}</button>
        </div>
      )}
      <div id={`${id}-filters-panel`} className="filter-fold-panel" data-testid={`${id}-filters-panel`}>
        {children}
        {open && count > 0 && (
          <button type="button" className="btn-text" data-testid={`btn-${id}-filters-reset`} onClick={onReset}>{t('filters.reset')}</button>
        )}
      </div>
    </div>
  )
}

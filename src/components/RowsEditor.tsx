// RowsEditor: editable rows with add, remove with undo, move up and move down. A row is a small grid on wide screens and a
// stacked card on the phone. With a summary each row starts closed on one line and opens on a tap or when a pointer into it
// is focused; without one the rows stay open.
import { Fragment, useEffect, useState, type ReactNode } from 'react'

import { ROW_FOCUS_EVENT, rowIndexForPointer } from '../app/row-summaries.ts'
import { t } from '../i18n/t.ts'

interface Removed<T> { index: number; row: T; open: boolean }

export function RowsEditor<T extends Record<string, unknown>>({ label, rows, onChange, newRow, renderRow, addLabel, emptyText, pointer, summary }: {
  label: string
  rows: readonly T[]
  onChange: (rows: T[]) => void
  newRow: () => T
  renderRow: (row: T, set: (key: string, value: unknown) => void, index: number, replace: (row: T) => void) => ReactNode
  addLabel?: string
  emptyText?: string
  pointer?: string
  summary?: (row: T, index: number) => string
}) {
  const [open, setOpen] = useState<Set<number>>(() => new Set())
  const [removed, setRemoved] = useState<Removed<T> | null>(null)
  const collapsible = summary !== undefined

  useEffect(() => {
    if (!collapsible) return undefined
    const onRequest = (event: Event) => {
      const index = rowIndexForPointer(pointer, (event as CustomEvent<string>).detail)
      if (index === null || index < 0 || index >= rows.length) return
      setOpen((prev) => (prev.has(index) ? prev : new Set(prev).add(index)))
    }
    window.addEventListener(ROW_FOCUS_EVENT, onRequest)
    return () => window.removeEventListener(ROW_FOCUS_EVENT, onRequest)
  }, [collapsible, pointer, rows.length])

  useEffect(() => {
    if (!collapsible) return
    setOpen((prev) => {
      let changed = false
      const next = new Set<number>()
      for (const index of prev) {
        if (index < rows.length) next.add(index)
        else changed = true
      }
      return changed ? next : prev
    })
  }, [collapsible, rows.length])

  const toggle = (index: number) => {
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }

  const move = (from: number, to: number) => {
    if (to < 0 || to >= rows.length) return
    setRemoved(null)
    const next = rows.slice()
    const item = next[from]!
    next[from] = next[to]!
    next[to] = item
    setOpen((prev) => {
      if (!prev.has(from) && !prev.has(to)) return prev
      const updated = new Set(prev)
      if (prev.has(to)) updated.add(from)
      else updated.delete(from)
      if (prev.has(from)) updated.add(to)
      else updated.delete(to)
      return updated
    })
    onChange(next)
  }
  const remove = (index: number) => {
    const row = rows[index]
    if (row === undefined) return
    setRemoved({ index, row, open: open.has(index) })
    setOpen((prev) => {
      const next = new Set<number>()
      for (const value of prev) {
        if (value < index) next.add(value)
        else if (value > index) next.add(value - 1)
      }
      return next
    })
    onChange(rows.filter((_, i) => i !== index))
  }
  const undo = () => {
    if (removed === null) return
    const index = Math.max(0, Math.min(removed.index, rows.length))
    const next = rows.slice()
    next.splice(index, 0, removed.row)
    setOpen((prev) => {
      const updated = new Set<number>()
      for (const value of prev) updated.add(value >= index ? value + 1 : value)
      if (removed.open) updated.add(index)
      return updated
    })
    setRemoved(null)
    onChange(next)
  }
  const setInRow = (index: number, key: string, value: unknown) => {
    setRemoved(null)
    const next = rows.slice()
    const row = { ...next[index] } as Record<string, unknown>
    if (value === undefined) delete row[key]
    else row[key] = value
    next[index] = row as T
    onChange(next)
  }
  const replaceRow = (index: number, row: T) => {
    setRemoved(null)
    const next = rows.slice()
    next[index] = row
    onChange(next)
  }
  const add = () => {
    setRemoved(null)
    setOpen((prev) => new Set(prev).add(rows.length))
    onChange([...rows, newRow()])
  }
  const removedAt = removed === null ? -1 : Math.min(removed.index, rows.length)
  const placeholder = removed === null ? null : (
    <li className="panel rows-editor-item rows-editor-removed" data-testid="row-removed">
      <div className="rows-editor-removed-row">
        <span className="t-label text-muted">{t('rows.removed')}</span>
        <button type="button" className="btn btn-back" data-testid="btn-row-undo" onClick={undo}>{t('rows.undo')}</button>
      </div>
    </li>
  )
  return (
    <section className="flex flex-col gap-2" data-testid="rows-editor">
      <h3 className="t-label m-0 text-muted">{label}</h3>
      {rows.length === 0 && removed === null && <p className="t-note m-0 text-muted">{emptyText ?? t('rows.empty')}</p>}
      {(rows.length > 0 || removed !== null) && (
        <ol className="rows-editor m-0 flex list-none flex-col gap-2 p-0">
          {rows.map((row, index) => {
            const isOpen = summary === undefined || open.has(index)
            return (
              <Fragment key={index}>
                {removedAt === index && placeholder}
                <li className="panel rows-editor-item" data-testid={`row-${index}`}>
                  {summary !== undefined && (
                    <button
                      type="button" className="rows-editor-open" data-testid={`btn-row-open-${index}`}
                      data-pointer={pointer === undefined ? undefined : `${pointer}/${index}`}
                      aria-expanded={isOpen} onClick={() => toggle(index)}
                    >
                      <span className="rows-editor-summary">{summary(row, index)}</span>
                    </button>
                  )}
                  {isOpen && (
                    <>
                      <div className="rows-editor-row fields-grid" role="group" aria-label={t('rows.row', { n: index + 1 })}>
                        {renderRow(
                          row,
                          (key, value) => setInRow(index, key, value),
                          index,
                          (nextRow) => replaceRow(index, nextRow),
                        )}
                      </div>
                      <div className="rows-editor-keys">
                        {rows.length >= 2 && (
                          <>
                            <button
                              type="button" className="btn btn-back" data-testid={`btn-row-up-${index}`}
                              data-pointer={pointer === undefined ? undefined : `${pointer}/${index}`}
                              disabled={index === 0} onClick={() => move(index, index - 1)}
                            >{t('rows.up')}</button>
                            <button
                              type="button" className="btn btn-back" data-testid={`btn-row-down-${index}`}
                              data-pointer={pointer === undefined ? undefined : `${pointer}/${index}`}
                              disabled={index === rows.length - 1} onClick={() => move(index, index + 1)}
                            >{t('rows.down')}</button>
                          </>
                        )}
                        <button
                          type="button" className="btn btn-back" data-testid={`btn-row-remove-${index}`}
                          data-pointer={pointer === undefined ? undefined : `${pointer}/${index}`}
                          onClick={() => remove(index)}
                        >{t('rows.remove')}</button>
                      </div>
                    </>
                  )}
                </li>
              </Fragment>
            )
          })}
          {removedAt === rows.length && placeholder}
        </ol>
      )}
      <div>
        <button
          type="button" className="btn" data-testid="btn-row-add" data-pointer={pointer}
          onClick={add}
        >
          {addLabel ?? t('rows.add')}
        </button>
      </div>
    </section>
  )
}

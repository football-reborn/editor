// RowsEditor: editable rows with add, remove, move up and move down. A row is a small grid on wide screens and a stacked card on
// the phone.
import type { ReactNode } from 'react'

import { t } from '../i18n/t.ts'

export function RowsEditor<T extends Record<string, unknown>>({ label, rows, onChange, newRow, renderRow, addLabel, emptyText, pointer }: {
  label: string
  rows: readonly T[]
  onChange: (rows: T[]) => void
  newRow: () => T
  renderRow: (row: T, set: (key: string, value: unknown) => void, index: number, replace: (row: T) => void) => ReactNode
  addLabel?: string
  emptyText?: string
  pointer?: string
}) {
  const move = (from: number, to: number) => {
    if (to < 0 || to >= rows.length) return
    const next = rows.slice()
    const item = next[from]!
    next[from] = next[to]!
    next[to] = item
    onChange(next)
  }
  const remove = (index: number) => onChange(rows.filter((_, i) => i !== index))
  const setInRow = (index: number, key: string, value: unknown) => {
    const next = rows.slice()
    const row = { ...next[index] } as Record<string, unknown>
    if (value === undefined) delete row[key]
    else row[key] = value
    next[index] = row as T
    onChange(next)
  }
  const replaceRow = (index: number, row: T) => {
    const next = rows.slice()
    next[index] = row
    onChange(next)
  }
  return (
    <section className="flex flex-col gap-2" data-testid="rows-editor">
      <h3 className="t-label m-0 text-muted">{label}</h3>
      {rows.length === 0 && <p className="t-note m-0 text-muted">{emptyText ?? t('rows.empty')}</p>}
      {rows.length > 0 && (
        <ol className="rows-editor m-0 flex list-none flex-col gap-2 p-0">
          {rows.map((row, index) => (
            <li key={index} className="panel rows-editor-item" data-testid={`row-${index}`}>
              <div className="rows-editor-row fields-grid" role="group" aria-label={t('rows.row', { n: index + 1 })}>
                {renderRow(
                  row,
                  (key, value) => setInRow(index, key, value),
                  index,
                  (nextRow) => replaceRow(index, nextRow),
                )}
              </div>
              <div className="rows-editor-keys">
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
                <button
                  type="button" className="btn btn-back" data-testid={`btn-row-remove-${index}`}
                  data-pointer={pointer === undefined ? undefined : `${pointer}/${index}`}
                  onClick={() => remove(index)}
                >{t('rows.remove')}</button>
              </div>
            </li>
          ))}
        </ol>
      )}
      <div>
        <button
          type="button" className="btn" data-testid="btn-row-add" data-pointer={pointer}
          onClick={() => onChange([...rows, newRow()])}
        >
          {addLabel ?? t('rows.add')}
        </button>
      </div>
    </section>
  )
}
